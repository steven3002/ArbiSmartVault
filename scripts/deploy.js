const hre = require("hardhat");

async function main() {
  const [deployer, beneficiary] = await hre.ethers.getSigners();

  console.log("Deploying Vault Manager with account:", deployer.address);

  // Deploy the Manager Contract
  const Vault = await hre.ethers.getContractFactory("ArbiSmartVault");
  const vaultManager = await Vault.deploy();
  await vaultManager.waitForDeployment();
  const address = await vaultManager.getAddress();
  
  console.log(`Manager Contract Deployed: ${address}`);

  //   create the first Vault 
  console.log("Creating first Vault...");

  const VESTING_DURATION = 1000; 
  const L1_BUFFER = hre.ethers.parseEther("0.05"); 
  const VESTING_AMOUNT = hre.ethers.parseEther("0.1");
  const IS_REVOCABLE = true;

  const tx = await vaultManager.createVault(
    beneficiary.address,
    VESTING_DURATION,
    L1_BUFFER,
    IS_REVOCABLE,
    { value: VESTING_AMOUNT + L1_BUFFER }
  );
  
  await tx.wait();
  console.log(`Vault #1 created for beneficiary: ${beneficiary.address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});