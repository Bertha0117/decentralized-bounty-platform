import { network } from "hardhat";
import { getAddress } from "ethers";
import { mkdir, writeFile } from "node:fs/promises";
const connection = await network.create();
const { ethers } = connection;
const [deployer] = await ethers.getSigners();
async function deploy(name: string, ...args: unknown[]) {
  const contract = await ethers.deployContract(name, args);
  await contract.waitForDeployment();
  console.log(name, contract.target);
  return contract;
}
// 模拟代币只允许出现在 Hardhat 的临时内存网络中。
const demo =
  connection.networkName === "default" &&
  !process.env.BOUNTY_ADDRESS &&
  !process.env.MOCK_USDC_ADDRESS;
const bounty = demo
  ? await (await deploy("TestToken", 18)).getAddress()
  : getAddress(process.env.BOUNTY_ADDRESS ?? "");
const cash = demo
  ? await (await deploy("TestToken", 6)).getAddress()
  : getAddress(process.env.MOCK_USDC_ADDRESS ?? "");
if (bounty === cash) throw Error("Token addresses must differ");
for (const [address, digits] of [
  [bounty, 18n],
  [cash, 6n],
] as const) {
  const asset = new ethers.Contract(
    address,
    ["function decimals() view returns(uint8)"],
    deployer,
  );
  if ((await asset.decimals()) !== digits)
    throw Error("Unexpected decimals for " + address);
}
const factory = await deploy("AMMFactory");
await (await factory.createPair(bounty, cash)).wait();
const pair = await ethers.getContractAt(
  "AMMPair",
  await factory.getPair(bounty, cash),
);
const router = await deploy("AMMRouter", factory.target);
const staking = await deploy("Staking", bounty, 1000, deployer.address);
if (demo) {
  const token = await ethers.getContractAt("TestToken", bounty);
  const stable = await ethers.getContractAt("TestToken", cash);
  await (await token.approve(router.target, 1000n * 10n ** 18n)).wait();
  await (await stable.approve(router.target, 1000n * 10n ** 6n)).wait();
  await (
    await router.addLiquidity(
      bounty,
      cash,
      1000n * 10n ** 18n,
      1000n * 10n ** 6n,
      0,
      0,
      ethers.MaxUint256,
    )
  ).wait();
  await (await token.approve(staking.target, 100n * 10n ** 18n)).wait();
  await (await staking.fundRewards(100n * 10n ** 18n)).wait();
}
const directory = "deployments/" + connection.networkName;
await mkdir(directory, { recursive: true });
const manifest = {
  chainId: String((await ethers.provider.getNetwork()).chainId),
  bounty,
  cash,
  admin: deployer.address,
  contracts: {} as Record<string, unknown>,
};
for (const [name, instance] of Object.entries({
  AMMFactory: factory,
  AMMPair: pair,
  AMMRouter: router,
  Staking: staking,
})) {
  manifest.contracts[name] = {
    address: instance.target,
    abi: JSON.parse(instance.interface.formatJson()),
  };
}
await writeFile(directory + "/defi.json", JSON.stringify(manifest, null, 2));
console.log("AMMPair", pair.target, "manifest", directory + "/defi.json");
