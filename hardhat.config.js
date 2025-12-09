require("@nomicfoundation/hardhat-ethers");
require("@dappsoverapps.com/hardhat-patch");
require("dotenv").config(); 


module.exports = {
  solidity: "0.8.19",
  
  networks: {
    hardhat: {
      chainId: 42161,
      mining: { auto: true, interval: 0 }
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 42161, //  Arbitrum One
    },
    arbitrumSepolia: {
      url: "https://sepolia-rollup.arbitrum.io/rpc",
      chainId: 421614,
      accounts: [process.env.PRIVATE_KEY || "0x0000000000000000000000000000000000000000000000000000000000000000"]
    }
  },

  // Configuration for @dappsoverapps/hardhat-patch 
  arbitrum: {
    enabled: true,           // Activates the precompile interception
    chainId: 42161,          // Matches hardhat network above
    arbOSVersion: 20,
    l1BaseFee: BigInt("100000000"), // 0.1 Gwei
    
    precompiles: { 
      mode: "shim" 
    },
    
    costing: {
      enabled: false,
      emulateNitro: false,
    },
  },

  paths: {
   
    tests: "test" 
  }
};