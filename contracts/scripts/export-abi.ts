import { mkdir, writeFile } from "node:fs/promises";
import { Interface } from "ethers";
import { artifacts } from "hardhat";

const contractNames = [
  "MockUSDC",
  "BountyToken",
  "BountyGovernor",
  "BountyEscrow",
  "AMMFactory",
  "AMMPair",
  "AMMRouter",
  "Staking",
  "WETH",
] as const;

const directory = new URL("../abi/", import.meta.url);
await mkdir(directory, { recursive: true });
for (const name of contractNames) {
  const artifact = await artifacts.readArtifact(name);
  const abi = JSON.parse(new Interface(artifact.abi).formatJson());
  await writeFile(new URL(name + ".json", directory), JSON.stringify(abi, null, 2) + "\n");
}
console.log("Exported", contractNames.length, "contract ABIs to contracts/abi/");
