// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/// @dev Canonical Arbitrum Precompile Interfaces
interface IArbSys {
    function arbBlockNumber() external view returns (uint256);
}

interface IArbGasInfo {
    function getCurrentTxL1GasFees() external view returns (uint256);
}

/**
 * @title ArbiSmartVault
 * @notice A linear vesting vault with L1-aware relayer automation.
 * @dev Uses Arbitrum precompiles for precise block timing and gas estimation.
 */
contract ArbiSmartVault {
    // --- Canonical Precompile Addresses ---
    address constant ARB_SYS_ADDR = 0x0000000000000000000000000000000000000064;
    address constant ARB_GAS_INFO = 0x000000000000000000000000000000000000006C;

    IArbSys private constant ARB_SYS = IArbSys(ARB_SYS_ADDR);
    IArbGasInfo private constant ARB_GAS = IArbGasInfo(ARB_GAS_INFO);

    // --- Configuration ---
    // 120% multiplier (20% margin) to ensure relayer never loses money on L1 spikes
    uint256 public constant RELAYER_FEE_MULTIPLIER = 120; 

    struct Vault {
        address depositor;
        address beneficiary;
        uint256 totalAmount;    // Total ETH intended for beneficiary
        uint256 claimedAmount;  // Amount already sent to beneficiary
        uint256 startBlock;     // L2 block when vesting begins
        uint256 endBlock;       // L2 block when vesting finishes
        uint256 l1FeeBuffer;    // Buffer for paying relayers
        bool isRevocable;       // Can depositor cancel?
        bool isRevoked;         // Has it been cancelled?
    }

    uint256 public vaultCount;
    mapping(uint256 => Vault) public vaults;

    // --- Events ---
    event VaultCreated(uint256 indexed id, address indexed beneficiary, uint256 totalAmount, uint256 startBlock, uint256 endBlock);
    event FundsClaimed(uint256 indexed id, address indexed beneficiary, uint256 amount, uint256 relayerFee);
    event VaultRevoked(uint256 indexed id, uint256 refundedAmount, uint256 bufferRefunded);

    // --- Modifiers ---
    modifier onlyDepositor(uint256 _id) {
        require(msg.sender == vaults[_id].depositor, "Not depositor");
        _;
    }

    modifier activeVault(uint256 _id) {
        require(vaults[_id].totalAmount > 0, "Does not exist");
        require(!vaults[_id].isRevoked, "Vault revoked");
        _;
    }

    /**
     * @notice Creates a vesting stream.
     * @param _beneficiary Recipient of funds.
     * @param _durationBlocks How long vesting lasts (0 for instant lock expiry is not supported here, use 1).
     * @param _l1BufferAmount Amount of msg.value reserved for relayers.
     * @param _revocable If true, depositor can cancel unvested portion.
     */
    function createVault(
        address _beneficiary, 
        uint256 _durationBlocks, 
        uint256 _l1BufferAmount,
        bool _revocable
    ) external payable returns (uint256 id) {
        require(_beneficiary != address(0), "Invalid beneficiary");
        require(_durationBlocks > 0, "Duration must be > 0");
        require(msg.value >= _l1BufferAmount, "Deposit < Buffer");

        uint256 vestAmount = msg.value - _l1BufferAmount;
        require(vestAmount > 0, "Vesting amount 0");

        id = ++vaultCount;
        Vault storage v = vaults[id];
        v.depositor = msg.sender;
        v.beneficiary = _beneficiary;
        v.totalAmount = vestAmount;
        v.l1FeeBuffer = _l1BufferAmount;
        v.isRevocable = _revocable;
        
        // Timing
        uint256 currentBlock = ARB_SYS.arbBlockNumber();
        v.startBlock = currentBlock;
        v.endBlock = currentBlock + _durationBlocks;

        emit VaultCreated(id, _beneficiary, vestAmount, currentBlock, v.endBlock);
    }

    /**
     * @notice Calculates currently vested amount (view).
     */
    function vestableAmount(uint256 _id) public view returns (uint256) {
        Vault storage v = vaults[_id];
        if (v.isRevoked) return 0;
        
        uint256 currentBlock = ARB_SYS.arbBlockNumber();

        if (currentBlock >= v.endBlock) {
            return v.totalAmount - v.claimedAmount;
        } 
        
        if (currentBlock <= v.startBlock) {
            return 0;
        }

        // Linear Vesting Math: (total * (now - start)) / (end - start)
        uint256 timeElapsed = currentBlock - v.startBlock;
        uint256 totalDuration = v.endBlock - v.startBlock;
        
        uint256 totalVested = (v.totalAmount * timeElapsed) / totalDuration;
        
        if (totalVested <= v.claimedAmount) return 0;

        return totalVested - v.claimedAmount;
    }

    /**
     * @notice Relayer-incentivized claim function.
     * @dev Anyone (Relayer) can call this. They get paid L1 fees + margin.
     */
    function processClaim(uint256 _id) external activeVault(_id) {
        Vault storage v = vaults[_id];
        
        // Calculate Payout
        uint256 claimable = vestableAmount(_id);
        require(claimable > 0, "Nothing to claim");

        // Calculate Relayer Fee
        uint256 relayerPayment = 0;
        if (msg.sender != v.beneficiary) {
            uint256 currentL1Cost = ARB_GAS.getCurrentTxL1GasFees();
            uint256 fee = (currentL1Cost * RELAYER_FEE_MULTIPLIER) / 100;
            
            // Cap fee at remaining buffer
            if (fee > v.l1FeeBuffer) {
                fee = v.l1FeeBuffer;
            }
            relayerPayment = fee;
            v.l1FeeBuffer -= fee;
        }

        // Update State (Effects)
        v.claimedAmount += claimable;

        // Interactions
        if (relayerPayment > 0) {
            (bool rSent, ) = msg.sender.call{value: relayerPayment}("");
            require(rSent, "Relayer pay failed");
        }

        (bool bSent, ) = v.beneficiary.call{value: claimable}("");
        require(bSent, "Beneficiary pay failed");

        emit FundsClaimed(_id, v.beneficiary, claimable, relayerPayment);
    }

    /**
     * @notice Allows depositor to stop the stream and recover unvested funds.
     */
    function revoke(uint256 _id) external onlyDepositor(_id) activeVault(_id) {
        Vault storage v = vaults[_id];
        require(v.isRevocable, "Not revocable");

        // Calculate what is owed to beneficiary so far
        uint256 owedToBeneficiary = vestableAmount(_id);
        
        // Calculate what is returned to depositor
        // Total - (AlreadyClaimed + CurrentlyOwed)
        uint256 refundAmount = v.totalAmount - (v.claimedAmount + owedToBeneficiary);
        uint256 bufferRefund = v.l1FeeBuffer; // Return unused gas buffer

        //  Update State
        v.isRevoked = true;
        v.l1FeeBuffer = 0;
        // effectively mark fully claimed so logic holds
        v.claimedAmount = v.totalAmount; 

        // Transfers
        // A. Pay Beneficiary their final vested portion
        if (owedToBeneficiary > 0) {
            (bool bSent, ) = v.beneficiary.call{value: owedToBeneficiary}("");
            require(bSent, "Beneficiary pay failed");
        }

        // Refund Depositor the rest
        uint256 totalRefund = refundAmount + bufferRefund;
        if (totalRefund > 0) {
            (bool dSent, ) = v.depositor.call{value: totalRefund}("");
            require(dSent, "Depositor refund failed");
        }

        emit VaultRevoked(_id, refundAmount, bufferRefund);
    }

    /**
     * @notice Top up the Relayer Gas Buffer if it runs low.
     */
    function topUpBuffer(uint256 _id) external payable activeVault(_id) {
        vaults[_id].l1FeeBuffer += msg.value;
    }
}