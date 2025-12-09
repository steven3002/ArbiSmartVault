const hre = require("hardhat");

async function main() {
  // Canonical Address for ArbGasInfo
  const ARB_GAS_INFO_ADDR = "0x000000000000000000000000000000000000006C";
  
  // Minimal ABI to read the prices
  const abi = [
    "function getPricesInWei() external view returns (uint256 l2BaseFee, uint256 l1BaseFeeEstimate, uint256 l1CalldataCost, uint256 l1StorageCost, uint256 congestionFee, uint256 aux)",
    "function getCurrentTxL1GasFees() external view returns (uint256)"
  ];

  const [signer] = await hre.ethers.getSigners();
  const arbGasInfo = new hre.ethers.Contract(ARB_GAS_INFO_ADDR, abi, signer);

  console.log("--- Arbitrum Gas Diagnostics ---");

  // Get the detailed price components
  const prices = await arbGasInfo.getPricesInWei();
  
  console.log(`L2 Base Fee:       ${prices.l2BaseFee} wei`);
  console.log(`L1 Base Fee (Est): ${prices.l1BaseFeeEstimate} wei`);
  console.log(`L1 Calldata Cost:  ${prices.l1CalldataCost} wei`);
  
  // Estimate a transaction cost
  // This gives  the L1 portion of the fee for the *current* call (which is empty), 
  const currentTxFee = await arbGasInfo.getCurrentTxL1GasFees();
  console.log(`\nBaseline L1 Fee for empty tx: ${currentTxFee} wei`);
  
  console.log("\nRecommendation:");
  console.log(`If L1 Base Fee is high, increase the Relayer Buffer.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});