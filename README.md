# 西语区重绘剧目库

剧目制作与复盘看板源码，**独立于麦当当选角库**（`madoangdoang-casting-room`），两者互不混用。

## 文件结构

- `index.html` — 页面入口（直接打开即可预览）
- `assets/app.js` — 筛选、渲染、云端读写、新增 / 编辑 / 删除、导出 CSV
- `assets/style.css` — 8pt 紧凑栅格、条头吸顶、粉色视觉体系
- `assets/data.js` — 离线兜底种子数据（仅 `window.DASH`，24 部剧）；线上以云端表为准
- `.nojekyll` — GitHub Pages 兼容

## 数据来源

线上部署在 WorkBuddy Cloud Service，应用 ID `wbapp_eP4yeqfFCrB9aaAexL6R2H`，数据表 `dramas`（公开读写，团队共享）；`assets/app.js` 中的 `CFG` 保存云端 endpoint 与 publishableKey。

字段：`alias`（剧名，业务键）、`launch`（上线日期 /「上线时间待定」）、`pay_mode`、`eps`、`dur`、`paywall`、`team`、`work_days`、`g7`、`g30`、`change_val`、`channel`、`tag1`、`tag2`、`detail`，`updated_at` 自动维护。

## 功能

- 月份多选、制作组 / 频道 / 一二级标签、关键词搜索
- 重点关注：7 日评级、30 日评级、等级变化（7 日→30 日）、详细数据
- 新增 / 编辑 / 删除剧目（写入云端 `dramas` 表）
- 按当前筛选条件导出 CSV

## 预览

本地直接打开 `index.html` 即可（离线时读取 `assets/data.js`）；线上分享地址以已发布版本为准。
