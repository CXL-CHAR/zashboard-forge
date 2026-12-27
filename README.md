# zashboard-forge

基于 [Zephyruso/zashboard](https://github.com/Zephyruso/zashboard)（v3.30.0，MIT License）客制化的多用户 Mihomo / OpenWrt Nikki 仪表盘，原生适配 [Mihomo Forge](https://github.com/CXL-CHAR/mihomo-forge) 路由器多人隔离模式的策略组规则。

## 客制化特性

- **两级用户钻取视图**：在「代理」页一级界面自动按 `[用户名] ` 前缀（兼容旧版 `👤 用户名 · `）聚类展示所有成员卡片，点击具体用户后进入该用户独立的策略组列表。
- **用户卡片实时摘要**：每张用户卡片直观呈现入口组当前路由路径（地区 → 最终出口节点）、入口延迟（点击延迟标签或右键卡片即可单独测速）、策略组数量、活跃连接数与去重后的实时下行速率。
- **清爽二级导航与前缀去噪**：
  - 顶部吸顶导航栏支持 `← 全部用户` 返回、`Esc` 键返回、浏览器前进/后退，以及横向胶囊快速切换其他成员。
  - 进入具体用户后，默认在展示层自动隐藏冗余的 `[用户名] ` 前缀（底层调用 Clash API 仍严格使用完整真实组名）。
  - 顶栏一键测速在进入具体用户后自动限定为**仅测速当前用户所涉节点**，不打扰其他舍友订阅。
- **宿舍多人专属便利**：
  - **本机默认用户**：点一下右上角星标，下次在本设备打开面板直达自己的策略组（数据存本地 `localStorage`，互不影响）。
  - **专属直达书签**：点一下链接图标复制 `#/proxies?user=<用户名>` 链接（兼容局域网纯 HTTP 路由器地址），发给舍友收藏或添加到手机主屏幕。
- **100% 通用兼容与防覆盖**：
  - 连接到普通单人配置或切换至 `GLOBAL` 模式时自动无缝退回原生平铺视图；可在代理设置中随时关闭或切换前缀显示。
  - 面板更新检查已改为指向本仓库，避免误触发上游更新覆盖回原版。

## OpenWrt / Nikki 部署方式

### 方式一：通过 Nikki `ui_url` 自动拉取（推荐）

在 OpenWrt LuCI → **Nikki → 混入配置 → 外部控制 → 面板地址（UI Url）** 中填入以下任一地址，然后重启或重载 Nikki：

- **无内置字体精简版（推荐，最省路由器 `/overlay` 闪存）**：
  ```text
  https://github.com/CXL-CHAR/zashboard-forge/archive/refs/heads/gh-pages-no-fonts.zip
  ```
- **CDN 字体版（体积同样轻量，界面字体按需联网加载）**：
  ```text
  https://github.com/CXL-CHAR/zashboard-forge/archive/refs/heads/gh-pages-cdn-fonts.zip
  ```
- **完整内嵌字体版（纯离线环境）**：
  ```text
  https://github.com/CXL-CHAR/zashboard-forge/archive/refs/heads/gh-pages.zip
  ```

或通过 SSH / UCI 命令设置：

```sh
uci set nikki.mixin.ui_url='https://github.com/CXL-CHAR/zashboard-forge/archive/refs/heads/gh-pages-no-fonts.zip'
uci commit nikki
rm -rf /etc/nikki/run/ui
/etc/init.d/nikki restart
```

### 方式二：手动上传离线构建包

本地构建精简版并将 `dist/` 内容上传覆盖至路由器 `/etc/nikki/run/ui/`：

```bash
pnpm install
pnpm run build:no-fonts
```

## 本地开发与多人 Mock 预览

仓库附带了模拟 Mihomo Forge Nikki 多用户场景的零依赖 Mock Clash API 服务：

```bash
# 终端 1：启动 4 用户宿舍场景 Mock 后端（默认端口 9999）
node test/mock-nikki-server.mjs

# 终端 2：启动前端开发服务器
pnpm run dev
```

打开页面后将后端地址指向 `http://127.0.0.1:9999`（密钥留空）即可直接体验完整的多人节点切换、测速与实时流量聚合效果。

## 致谢与协议

本仓库基于 [Zephyruso/zashboard](https://github.com/Zephyruso/zashboard) 修改开发，沿用原始 [MIT License](./LICENSE)。
