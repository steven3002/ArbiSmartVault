const { expect } = require("chai");
const { ethers, network } = require("hardhat");

describe("ArbiSmartVault", function () {
  let vaultManager, owner, beneficiary, relayer;
  
  // Test parameters
  const DURATION = 100;
  const BUFFER = ethers.parseEther("0.1");
  const DEPOSIT = ethers.parseEther("1.0");
  const TOTAL_VALUE = ethers.parseEther("1.1"); // 1.0 + 0.1

  beforeEach(async function () {
    [owner, beneficiary, relayer] = await ethers.getSigners();
    
    // Deploy the Manager
    const Vault = await ethers.getContractFactory("ArbiSmartVault");
    vaultManager = await Vault.deploy();
    await vaultManager.waitForDeployment();

    // Create a specific Vault for testing (ID 1)
    await vaultManager.createVault(
        beneficiary.address, 
        DURATION, 
        BUFFER, 
        true, // Revocable
        { value: TOTAL_VALUE }
    );
  });

  it("Should separate Vesting Amount from Buffer correctly", async function () {
    const v = await vaultManager.vaults(1);
    
    // Equality checks (.equal)
    expect(v.totalAmount).to.equal(DEPOSIT);
    expect(v.l1FeeBuffer).to.equal(BUFFER);
    expect(v.beneficiary).to.equal(beneficiary.address);
  });

  it("Should allow Relayer to claim and get paid", async function () {
    // Advance time (50 blocks = 50% duration)
    await network.provider.send("hardhat_mine", ["0x32"]); 

    //  Relayer claims on Vault ID 1
    const tx = await vaultManager.connect(relayer).processClaim(1);
    await tx.wait();

    // Check State
    const v = await vaultManager.vaults(1);
    
    // Vesting: 50% of 1.0 ETH = 0.5 ETH
    const expected = ethers.parseEther("0.5");
    const tolerance = ethers.parseEther("0.02");
    
    // Perform the comparison manually, then check if TRUE
    const isAboveMin = v.claimedAmount >= (expected - tolerance);
    const isBelowMax = v.claimedAmount <= (expected + tolerance);
    
    expect(isAboveMin, "Claimed amount too low").to.be.true;
    expect(isBelowMax, "Claimed amount too high").to.be.true;

    // Buffer should decrease (Relayer got paid)
    expect(v.l1FeeBuffer < BUFFER, "Buffer did not decrease").to.be.true;
  });

  it("Should allow Revocation and refund Depositor", async function () {
    // Advance time (50 blocks)
    await network.provider.send("hardhat_mine", ["0x32"]); 

    // Owner Revokes Vault ID 1
    const balBefore = await ethers.provider.getBalance(owner.address);
    const tx = await vaultManager.connect(owner).revoke(1);
    const receipt = await tx.wait();
    const gasUsed = receipt.gasUsed * receipt.gasPrice;

    // Verify Refund
    // Owner gets back: Remaining Vesting (~0.5) + Remaining Buffer (~0.1)
    const balAfter = await ethers.provider.getBalance(owner.address);
    const refundReceived = balAfter - balBefore + gasUsed;

    // 0.6 ETH total expected
    const expected = ethers.parseEther("0.6");
    const tolerance = ethers.parseEther("0.02");

    // Perform the comparison manually
    const isAboveMin = refundReceived >= (expected - tolerance);
    const isBelowMax = refundReceived <= (expected + tolerance);

    expect(isAboveMin, "Refund too low").to.be.true;
    expect(isBelowMax, "Refund too high").to.be.true;

    //  Verify Vault is marked revoked
    const v = await vaultManager.vaults(1);
    expect(v.isRevoked).to.equal(true);
  });
});