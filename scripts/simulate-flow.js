const hre = require("hardhat");

async function main() {
  const [depositor, beneficiary, relayer] = await hre.ethers.getSigners();
  
  // DEPLOY THE MANAGER 
  console.log("1. Deploying Vault Manager...");
  const Vault = await hre.ethers.getContractFactory("ArbiSmartVault");
  const vaultManager = await Vault.deploy(); 
  await vaultManager.waitForDeployment();
  const managerAddress = await vaultManager.getAddress();
  console.log(`   Manager deployed to: ${managerAddress}`);

  // CREATE A VAULT
  console.log("\n2. Creating a new Vesting Vault...");
  const DURATION = 200; // blocks
  const BUFFER = hre.ethers.parseEther("0.1");
  const AMOUNT = hre.ethers.parseEther("1.0");
  
 
  const createTx = await vaultManager.createVault(
      beneficiary.address, 
      DURATION, 
      BUFFER, 
      true, 
      { value: AMOUNT + BUFFER } // Send ETH 
  );
  await createTx.wait();
  
  console.log("   Vault #1 created successfully.");

  // CHECK INITIAL STATE
  console.log(`\n3. Checking status...`);
  // Note:  accessing the vault by ID (1)
  let vestable = await vaultManager.vestableAmount(1); 
  console.log(`   Initial vestable amount: ${hre.ethers.formatEther(vestable)} ETH (Should be 0)`);

  // TIME TRAVEL (Simulate 50% duration)
  console.log("\n4. Simulating Time Travel (100 blocks)...");
  await hre.network.provider.send("hardhat_mine", ["0x64"]); // 0x64 = 100 blocks
  
  // RELAYER CHECKS PROFITABILITY
  vestable = await vaultManager.vestableAmount(1);
  console.log(`   Vestable now: ${hre.ethers.formatEther(vestable)} ETH`);
  
  console.log("\n5. Relayer executes processClaim()...");
  const relayerBalanceBefore = await hre.ethers.provider.getBalance(relayer.address);
  
  // Relayer calls processClaim on ID 1
  const tx = await vaultManager.connect(relayer).processClaim(1);
  const receipt = await tx.wait();
  
  const gasUsed = receipt.gasUsed * receipt.gasPrice;
  const relayerBalanceAfter = await hre.ethers.provider.getBalance(relayer.address);
  
  // ANALYZE RESULTS
  console.log("   Transaction confirmed.");
  
  const actualProfit = relayerBalanceAfter - relayerBalanceBefore + gasUsed;
  
  console.log("-----------------------------------------");
  console.log(`Relayer "Profit": ${hre.ethers.formatEther(actualProfit)} ETH`);
  console.log("-----------------------------------------");
  
  if (actualProfit > 0n) {
    console.log("SUCCESS: Relayer was reimbursed!");
  } else {
    console.log("NOTE: Check precompiles.config.json if profit is 0.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});