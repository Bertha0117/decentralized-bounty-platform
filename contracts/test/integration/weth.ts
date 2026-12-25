import assert from "node:assert/strict";
import { parseEther } from "ethers";
import { network } from "hardhat";

const { ethers } = await network.create();
const [depositor, recipient] = await ethers.getSigners();
const weth = await ethers.deployContract("WETH");
await weth.waitForDeployment();

const depositAmount = parseEther("1");
const transferAmount = parseEther("0.25");

assert.equal(await weth.decimals(), 18n);
assert.equal(await weth.totalSupply(), 0n);
await (await weth.deposit({ value: depositAmount })).wait();
assert.equal(await weth.balanceOf(depositor.address), depositAmount);
assert.equal(await ethers.provider.getBalance(weth.target), depositAmount);

await (await weth.approve(recipient.address, transferAmount)).wait();
await (await weth.connect(recipient).transferFrom(
  depositor.address,
  recipient.address,
  transferAmount,
)).wait();
assert.equal(await weth.balanceOf(recipient.address), transferAmount);
assert.equal(await weth.totalSupply(), depositAmount);

await assert.rejects(
  weth.connect(recipient).withdraw.staticCall(transferAmount + 1n),
  /ERC20InsufficientBalance/,
);
const beforeWithdrawal = await ethers.provider.getBalance(recipient.address);
const receipt = await (await weth.connect(recipient).withdraw(transferAmount)).wait();
assert.ok(receipt);
assert.equal(
  await ethers.provider.getBalance(recipient.address),
  beforeWithdrawal + transferAmount - receipt.fee,
);
assert.equal(await weth.balanceOf(recipient.address), 0n);
assert.equal(await weth.totalSupply(), depositAmount - transferAmount);
assert.equal(await ethers.provider.getBalance(weth.target), depositAmount - transferAmount);

await (await recipient.sendTransaction({ to: weth.target, value: transferAmount })).wait();
assert.equal(await weth.balanceOf(recipient.address), transferAmount);
assert.equal(await weth.totalSupply(), depositAmount);
assert.equal(await ethers.provider.getBalance(weth.target), depositAmount);

console.log("PASS WETH deposit, allowance, transfer, withdrawal and ETH reserves");
