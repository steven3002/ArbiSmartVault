const hre = require("hardhat");

async function main() {
  const [relayer] = await hre.ethers.getSigners();
  

  const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";  // <== i deployed localy; as you can see this address is the same as the first deployed contraCT address in a local env
  const vaultContract = await hre.ethers.getContractAt("ArbiSmartVault", CONTRACT_ADDRESS);

  console.log(`🤖 Relayer Bot started on ${relayer.address}`);
  console.log(`Watching contract: ${CONTRACT_ADDRESS}`);

  // Define a check loop
  setInterval(async () => {
    try {
      // Get the number of vaults
      const count = await vaultContract.vaultCount();
      
      // Loop through recent vaults (optimization: don't check old ones indefinitely)
      for (let i = 1; i <= count; i++) {
        
        // Check if vault is active
        const v = await vaultContract.vaults(i);
        if (v.totalAmount == v.claimedAmount || v.isRevoked) continue;

        // Check how much is claimable
        const claimable = await vaultContract.vestableAmount(i);
        
        // THRESHOLD: Only claim if > 0.01 ETH is pending (to make it worth the gas)
        if (claimable > hre.ethers.parseEther("0.01")) {
          
            console.log(`\nFound claimable vault ID: ${i}`);
            console.log(`Amount: ${hre.ethers.formatEther(claimable)} ETH`);
            
            // OPTIONAL: Pre-flight check
            // Estimate gas cost of the claim transaction
            // const estGas = await vaultContract.connect(relayer).processClaim.estimateGas(i);
            // Check if v.l1FeeBuffer > estGas * L1_Oracle_Price...
            
            console.log("Executing claim...");
            const tx = await vaultContract.connect(relayer).processClaim(i);
            await tx.wait();
            console.log(`✅ Claimed! Tx: ${tx.hash}`);
        }
      }
    } catch (err) {
      console.error("Bot Error:", err.message);
    }
  }, 10000); // Run every 10 seconds
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});