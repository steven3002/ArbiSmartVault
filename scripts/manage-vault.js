const hre = require("hardhat");

async function main() {
  const [signer] = await hre.ethers.getSigners();
  const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";  // <== i deployed localy; as you can see this address is the same as the first deployed contraCT address in a local env
  const VAULT_ID = 1; 
  const vaultContract = await hre.ethers.getContractAt("ArbiSmartVault", CONTRACT_ADDRESS, signer);

  // Parse command line arguments to decide action
  // Usage: npx hardhat run scripts/manage-vault.js --network arbitrumSepolia
  
  console.log(`\n--- Managing Vault #${VAULT_ID} ---`);
  
  //  Fetch Status
  const v = await vaultContract.vaults(VAULT_ID);
  const vestable = await vaultContract.vestableAmount(VAULT_ID);
  
  console.log(`Beneficiary: ${v.beneficiary}`);
  console.log(`Total:       ${hre.ethers.formatEther(v.totalAmount)} ETH`);
  console.log(`Claimed:     ${hre.ethers.formatEther(v.claimedAmount)} ETH`);
  console.log(`Vestable:    ${hre.ethers.formatEther(vestable)} ETH`);
  console.log(`Gas Buffer:  ${hre.ethers.formatEther(v.l1FeeBuffer)} ETH`);
  console.log(`Revocable:   ${v.isRevocable}`);
  console.log(`Revoked:     ${v.isRevoked}`);

  // --- ACTIONS  ---

  // ACTION A: Top Up Gas Buffer (if buffer is low)
  /*
  console.log("\n> Action: Topping up Gas Buffer...");
  const topUpTx = await vaultContract.topUpBuffer(VAULT_ID, { value: hre.ethers.parseEther("0.01") });
  await topUpTx.wait();
  console.log("✅ Buffer topped up!");
  */

  // ACTION B: Revoke (Cancel the stream)
  
  if (v.isRevocable && !v.isRevoked) {
      console.log("\n> Action: Revoking Vault...");
      const revokeTx = await vaultContract.revoke(VAULT_ID);
      const receipt = await revokeTx.wait();
      console.log(`✅ Vault revoked! Check tx: ${receipt.hash}`);
  } else {
      console.log("\n> Cannot revoke (already revoked or not allowed).");
  }
  
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});