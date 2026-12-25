import { mkdir, rename, writeFile } from "node:fs/promises";
import { parseUnits } from "ethers";
import { network } from "hardhat";
import { deployContract, deployDeFi, exportContracts, seedDeFi } from "./deployment-helpers.js";

const connection = await network.create();
const { ethers } = connection;
const { chainId } = await ethers.provider.getNetwork();
if (connection.networkName !== "localhost" || chainId !== 31337n) {
  throw new Error("Start a Hardhat node on localhost with chain ID 31337 before deploying.");
}

const [deployer, publisher, worker, voter] = await ethers.getSigners();
if (!voter) throw new Error("The local demo requires at least four Hardhat accounts.");

const mockUsdc = await deployContract(ethers, "MockUSDC");
const bountyToken = await deployContract(ethers, "BountyToken");
const cash = await mockUsdc.getAddress();
const bounty = await bountyToken.getAddress();
const governor = await deployContract(ethers, "BountyGovernor", bounty);
const escrow = await deployContract(ethers, "BountyEscrow", cash, await governor.getAddress());
const defi = await deployDeFi(ethers, bounty, cash, deployer.address);
await seedDeFi(bountyToken, mockUsdc, defi);
const weth = await deployContract(ethers, "WETH");

const initialCash = parseUnits("500", 6);
const votingBalance = parseUnits("5000", 18);
await (await mockUsdc.transfer(publisher.address, initialCash)).wait();
await (await mockUsdc.transfer(worker.address, initialCash)).wait();
await (await bountyToken.transfer(voter.address, votingBalance)).wait();
const voterToken = await ethers.getContractAt("BountyToken", bounty, voter);
await (await voterToken.delegate(voter.address)).wait();

const directory = "deployments/localhost";
const filename = directory + "/platform.json";
const manifest = {
  network: connection.networkName,
  chainId: chainId.toString(),
  rpcUrl: "http://127.0.0.1:8545",
  deploymentBlock: await ethers.provider.getBlockNumber(),
  admin: deployer.address,
  demoAccounts: {
    publisher: publisher.address,
    worker: worker.address,
    voter: voter.address,
  },
  contracts: await exportContracts({
    MockUSDC: mockUsdc,
    BountyToken: bountyToken,
    BountyGovernor: governor,
    BountyEscrow: escrow,
    ...defi,
    WETH: weth,
  }),
};

await mkdir(directory, { recursive: true });
const temporaryFile = filename + "." + process.pid + ".tmp";
await writeFile(temporaryFile, JSON.stringify(manifest, null, 2) + "\n");
await rename(temporaryFile, filename);
console.log("AMMPair", defi.AMMPair.target);
console.log("Local deployment manifest:", filename);
