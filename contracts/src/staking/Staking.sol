// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {
    IERC20,
    SafeERC20
} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
/// @title 预付奖励、单币本金的简单年化质押池
/// @dev 奖励以代币最小单位的 1/SCALE 记账，整数部分可领，小数保留至下次。
/// 管理员只能追加资金或移交管理权，不能提取用户本金、修改利率或挪用已计提奖励。
contract Staking is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;
    /// @dev 精度取计息分母的整数倍，避免频繁结算反复截断每秒收益。
    uint256 private constant SCALE = 365 days * 10000 * 1e16;
    IERC20 public immutable token;
    uint256 public immutable aprBps;
    uint256 public totalStaked;
    uint256 public lastUpdate;
    uint256 private index;
    uint256 private budgetScaled;
    mapping(address => uint256) public stakedBalance;
    mapping(address => uint256) private paidIndex;
    mapping(address => uint256) private creditScaled;
    mapping(address => uint256) private start;
    mapping(address => uint256) private pastDuration;
    event Staked(address indexed user, uint256 amount);
    event Unstaked(address indexed user, uint256 amount);
    event RewardPaid(address indexed user, uint256 amount);
    event RewardsFunded(address indexed funder, uint256 amount);
    error InvalidAmount();
    error UnsupportedToken();
    /// @param asset 质押与奖励共用的标准 BOUNTY 代币。
    /// @param rateBps 简单年化基点，1000 表示 10%，最高 100%。
    /// @param admin 奖励注资管理员，可通过两步交接给治理合约。
    constructor(IERC20 asset, uint256 rateBps, address admin) Ownable(admin) {
        if (address(asset).code.length == 0) revert UnsupportedToken();
        if (rateBps == 0 || rateBps > 10000) revert InvalidAmount();
        token = asset;
        aprBps = rateBps;
        lastUpdate = block.timestamp;
    }
    /// @dev 同一时间段内所有本金共享相同的单位增量。先按预算封顶，再按用户份额计提。
    function _increment() private view returns (uint256) {
        if (totalStaked == 0) return 0;
        return
            Math.min(
                ((block.timestamp - lastUpdate) * aprBps * SCALE) /
                    (365 days * 10000),
                budgetScaled / totalStaked
            );
    }
    function _update(address user) private {
        uint256 delta = _increment();
        budgetScaled -= delta * totalStaked;
        index += delta;
        lastUpdate = block.timestamp;
        creditScaled[user] += stakedBalance[user] * (index - paidIndex[user]);
        paidIndex[user] = index;
    }
    /// @notice 未分配奖励，不包含本金与已计提的待领奖励。
    function availableRewards() external view returns (uint256) {
        return (budgetScaled - _increment() * totalStaked) / SCALE;
    }
    /// @notice 当前可以实际领取的最小单位整数金额，含上次操作后新产生的收益。
    function earned(address user) public view returns (uint256) {
        return
            (creditScaled[user] +
                stakedBalance[user] *
                    (index + _increment() - paidIndex[user])) / SCALE;
    }
    /// @notice 历次余额非零区间的累计秒数，追加和部分退出不会重置计时。
    function stakingDuration(address user) external view returns (uint256) {
        return
            pastDuration[user] +
            (stakedBalance[user] == 0 ? 0 : block.timestamp - start[user]);
    }
    function _receive(uint256 amount) private {
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) - beforeBalance != amount)
            revert UnsupportedToken();
    }
    /// @notice 预付真实奖励。先结算旧预算，因此补款不会追溯填补枯竭期。
    function fundRewards(uint256 amount) external onlyOwner nonReentrant {
        if (amount == 0) revert InvalidAmount();
        _update(msg.sender);
        _receive(amount);
        budgetScaled += amount * SCALE;
        emit RewardsFunded(msg.sender, amount);
    }
    /// @notice 增加本金，新增部分仅从当前时间开始获得收益。
    function stake(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        _update(msg.sender);
        _receive(amount);
        if (stakedBalance[msg.sender] == 0) start[msg.sender] = block.timestamp;
        stakedBalance[msg.sender] += amount;
        totalStaked += amount;
        emit Staked(msg.sender, amount);
    }
    /// @notice 随时取回部分或全部本金，已累计收益独立保留，奖励耗尽不阻止退出。
    function unstake(uint256 amount) external nonReentrant {
        if (amount == 0 || amount > stakedBalance[msg.sender])
            revert InvalidAmount();
        _update(msg.sender);
        totalStaked -= amount;
        stakedBalance[msg.sender] -= amount;
        if (stakedBalance[msg.sender] == 0)
            pastDuration[msg.sender] += block.timestamp - start[msg.sender];
        token.safeTransfer(msg.sender, amount);
        emit Unstaked(msg.sender, amount);
    }
    /// @notice 领取全部整数收益。先扣减应付余额，再转账，防止同一收益重复领取。
    function claim() external nonReentrant returns (uint256 reward) {
        _update(msg.sender);
        reward = creditScaled[msg.sender] / SCALE;
        if (reward == 0) revert InvalidAmount();
        creditScaled[msg.sender] %= SCALE;
        token.safeTransfer(msg.sender, reward);
        emit RewardPaid(msg.sender, reward);
    }
}
