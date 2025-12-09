# 📘 ArbiSmartVault

**ArbiSmartVault** is a decentralized, automated linear vesting protocol built specifically for the **Arbitrum** Layer 2 network. It leverages Arbitrum-native precompiles (`ArbSys` and `ArbGasInfo`) to provide precise block-based timing and real-time L1 gas reimbursement for relayers.

-----

## 🏗 System Architecture

The system operates on a "Hub and Spoke" logic where a single **Manager Contract** creates and tracks individual vesting streams (Vaults).

### Core Components

| Component | Description |
| :--- | :--- |
| **ArbiSmartVault.sol** | The main smart contract managing all escrow funds and vesting logic. |
| **ArbSys (Precompile)** | Canonical contract at `0x...64`. Used to fetch the precise L2 block number for sub-minute vesting granularity. |
| **ArbGasInfo (Precompile)** | Canonical contract at `0x...6C`. Used to calculate the real-time cost of posting data to Ethereum L1. |
| **Relayer Bot** | An off-chain script that monitors active vaults and executes claims when profitable, ensuring "set and forget" automation. |
| **Gas Buffer** | A side-pool of ETH attached to each vault, reserved specifically to reimburse relayers for transaction costs. |

-----

## 🧠 Smart Contract Specification

**Contract Name:** `ArbiSmartVault`
**Solidity Version:** `^0.8.19`

### 1\. The Vesting Logic (Streaming)

Unlike standard time-locks that release funds all at once, `ArbiSmartVault` implements **Linear Vesting**.

  * **Start Block:** Block number when the vault is created.
  * **End Block:** `Start Block + Duration`.
  * **Formula:**
    $$\text{Claimable} = \left( \frac{\text{Total} \times (\text{CurrentBlock} - \text{StartBlock})}{\text{Duration}} \right) - \text{AlreadyClaimed}$$

### 2\. The Relayer Incentive Model

To ensure funds are delivered without the beneficiary needing to pay gas, a **Relayer** (Keeper) is incentivized to call the `processClaim()` function.

  * **L1 Fee Estimation:** The contract queries `ArbGasInfo.getCurrentTxL1GasFees()`.
  * **Safety Margin:** A multiplier (default 120%) is applied to the estimated fee to cover fluctuations and provide profit.
  * **Payout:** The calculated fee is withdrawn from the Vault's `l1FeeBuffer` and sent to the Relayer `msg.sender`.

### 3\. Key Functions

| Function | Visibility | Description |
| :--- | :--- | :--- |
| `createVault(...)` | `external payable` | Initializes a new stream. `msg.value` is split into Vesting Amount and Gas Buffer. |
| `processClaim(id)` | `external` | **The Engine.** Calculates vested amount, pays the relayer from the buffer, and sends funds to the beneficiary. |
| `revoke(id)` | `external` | Allows the depositor to cancel a stream. Refunds unvested tokens and remaining gas buffer to the depositor. |
| `topUpBuffer(id)` | `external payable` | Adds more ETH to the relayer gas buffer if it runs low. |
| `vestableAmount(id)` | `public view` | Returns the exact amount of ETH currently waiting to be claimed. |

-----

## 🛠 Technical Configuration

The project utilizes the **Hardhat Patch** (`@dappsoverapps/hardhat-patch`) to simulate Arbitrum precompiles locally. This allows for full integration testing without a running Nitro node.

### Prerequisites

  * Node.js v16+
  * NPM or Yarn

### File Structure

```text
arbitrum-escrow-hardhat/
├── contracts/
│   └── ArbiSmartVault.sol       # The Source Code
├── scripts/
│   ├── deploy.js                # Deployment Script
│   ├── simulate-flow.js         # Integration Test (Time Travel)
│   ├── relayer-bot.js           # The Automation Bot
│   ├── manage-vault.js          # Admin Tools (Revoke/TopUp)
│   └── check-gas.js             # L1 Price Debugger
├── test/
│   └── ArbiSmartVault.test.js   # Formal Unit Tests (Chai)
├── hardhat.config.js            # Network & Patch Config
└── precompiles.config.json      # Simulation Data for Precompiles
```

### Configuration Files

**`hardhat.config.js`**
Configures the network connection and the patch mode.

  * **Networks:** `hardhat` (Local Shim), `localhost` (Local Node), `arbitrumSepolia` (Public Testnet).
  * **Patch:** Enabled with `mode: "shim"`.

**`precompiles.config.json`**
Defines the return values for `ArbGasInfo` during local testing.

  * **Key Setting:** `pricesInWei` Index 1 is set to `100000000` (0.1 Gwei) to ensure non-zero relayer fees during tests.

-----

## 🚀 Usage Guide

### 1\. Installation

Initialize the project and install dependencies.

```bash
npm install
```

### 2\. Formal Verification (Unit Tests)

Run the Chai assertion suite to verify the mathematical integrity of vesting, splitting, and revocation logic.

```bash
npx hardhat test
```

**Expected Output:** 3 Passing Tests.

### 3\. Local Simulation (Integration)

Spin up a local node and run the full lifecycle simulation.

**Terminal 1 (Node):**

```bash
npx hardhat node
```

**Terminal 2 (Deploy & Bot):**

```bash
# Deploy the Manager
npx hardhat run scripts/deploy.js --network localhost

# Start the Relayer Bot
# (Update scripts/relayer-bot.js with the new address first)
npx hardhat run scripts/relayer-bot.js --network localhost
```

**Terminal 3 (Trigger):**
Advance the block number to force vesting completion.

```bash
curl --data '{"jsonrpc": "2.0", "method": "hardhat_mine", "params": ["0xC8"], "id": 1}' -H "Content-Type: application/json" http://127.0.0.1:8545
```

### 4\. Testnet Deployment

Deploy to **Arbitrum Sepolia**. Ensure a private key with ETH is configured in `hardhat.config.js`.

```bash
npx hardhat run scripts/deploy.js --network arbitrumSepolia
```

Start the bot on the live network:

```bash
npx hardhat run scripts/relayer-bot.js --network arbitrumSepolia
```

-----

## 📊 Operational Scripts

### `scripts/deploy.js`

Deploys the contract and immediately opens a sample vault.

  * **Modifiable Constants:** `VESTING_DURATION` (Blocks), `L1_BUFFER` (ETH), `VESTING_AMOUNT` (ETH).

### `scripts/relayer-bot.js`

A persistent process that:

1.  Scans the contract for all active vaults.
2.  Checks `vestableAmount()`.
3.  Checks if the claim is profitable (Claim \> Threshold).
4.  Executes `processClaim()`.

### `scripts/manage-vault.js`

A CLI tool for the Depositor.

  * **Command:** `npx hardhat run scripts/manage-vault.js --network <network_name>`


-----