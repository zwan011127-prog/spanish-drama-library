# 西语区重绘剧目库

剧目制作与复盘看板源码，**独立于麦当当选角库**（`madoangdoang-casting-room`），两者互不混用。

## 文件结构

- `index.html` — 页面入口（直接打开即可预览）
- `assets/app.js` — 筛选、渲染、云端读写、新增 / 编辑 / 删除、导出 CSV
- `assets/style.css` — 8pt 紧凑栅格、条头吸顶、粉色视觉体系
- `assets/options.js` — **固定选项清单**（制作组成员 / 一级标签 / 二级标签），筛选下拉与填表下拉共用
- `assets/data.js` — 离线兜底种子数据（仅 `window.DASH`，24 部剧）；线上以云端表为准
- `.nojekyll` — GitHub Pages 兼容

## 数据来源

线上部署在 WorkBuddy Cloud Service，应用 ID `wbapp_eP4yeqfFCrB9aaAexL6R2H`，数据表 `dramas`（公开读写，团队共享）；`assets/app.js` 中的 `CFG` 保存云端 endpoint 与 publishableKey。

字段：`alias`（剧名，业务键）、`launch`（上线日期 /「上线时间待定」）、`pay_mode`、`eps`、`dur`、`paywall`、`team`、`work_days`、`g7`、`g30`、`change_val`、`channel`、`tag1`、`tag2`、`detail`，`updated_at` 自动维护。

## 选项清单维护

「制作组 / 一级标签 / 二级标签」的筛选选项与填表选项统一来自 `assets/options.js`，其中 `tag1` / `tag2` 依据《短剧主线标签规范 v1.0》（2026-12-24 定稿）：

- `team`：`["内部", "外部"]`
- `tag1`：一级六类（爱情、家庭／豪门、逆袭、悬疑、奇幻、成长／争霸）
- `tag2`：41 个二级定稿枚举（按一级分组排列，含爱情类兜底值「关系抉择（兜底）」）

- **重命名 / 删除选项**：直接修改 `assets/options.js` 的数组，重新部署即可；若云端已有剧目还用着旧值，需同步批量更新 `dramas` 表对应字段。
- **新增选项**：改数组，或在填表弹窗点「＋ 新增」临时添加（仅保存在当前浏览器，方便临时录入）。
- 制作组在填表时多选，保存为英文逗号分隔的组合值（如 `内部,外部`）；筛选下拉按成员级匹配，历史值不会丢。

## 功能

- 月份多选、制作组 / 频道 / 一二级标签、关键词搜索
- 重点关注：7 日评级、30 日评级、等级变化（7 日→30 日）、详细数据
- 新增 / 编辑 / 删除剧目（写入云端 `dramas` 表）
- 按当前筛选条件导出 CSV

## 预览

本地直接打开 `index.html` 即可（离线时读取 `assets/data.js`）；线上分享地址以已发布版本为准。
