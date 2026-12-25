import { mkdir, writeFile } from "node:fs/promises";
import { getAddress } from "ethers";
import { network } from "hardhat";
import { deployContract, deployDeFi, exportContracts, seedDeFi } from "./deployment-helpers.js";

const connection = await network.create();
const { ethers } = connection;
const [deployer] = await ethers.getSigners();

// 模拟代币只允许出现在 Hardhat 的临时内存网络中。
const demo =
  connection.networkName === "default" &&
  !process.env.BOUNTY_ADDRESS &&
  !process.env.MOCK_USDC_ADDRESS;

const demoBounty = demo ? await deployContract(ethers, "TestToken", 18) : undefined;
const demoCash = demo ? await deployContract(ethers, "TestToken", 6) : undefined;
const bounty = demoBounty
  ? await demoBounty.getAddress()
  : getAddress(process.env.BOUNTY_ADDRESS ?? "");
const cash = demoCash
  ? await demoCash.getAddress()
  : getAddress(process.env.MOCK_USDC_ADDRESS ?? "");
const defi = await deployDeFi(ethers, bounty, cash, deployer.address);
if (demoBounty && demoCash) await seedDeFi(demoBounty, demoCash, defi);

const directory = "deployments/" + connection.networkName;
await mkdir(directory, { recursive: true });
const manifest = {
  chainId: String((await ethers.provider.getNetwork()).chainId),
  bounty,
  cash,
  admin: deployer.address,
  contracts: await exportContracts(defi),
};
await writeFile(directory + "/defi.json", JSON.stringify(manifest, null, 2));
console.log("AMMPair", defi.AMMPair.target, "manifest", directory + "/defi.json");
