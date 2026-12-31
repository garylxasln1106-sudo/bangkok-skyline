# Gary 的作品库

统一入口：<https://garylxasln1106-sudo.github.io/bangkok-skyline/>

此仓库通过 GitHub Pages 发布，根目录、`main` 分支，包含公开视频与交互作品。

## 当前内容

- [两家酒店，一个月 · 播放页](https://garylxasln1106-sudo.github.io/bangkok-skyline/videos/thailand-bd-focus/)
- [同一视频的 MP4 直链](https://garylxasln1106-sudo.github.io/bangkok-skyline/media/thailand-bd-two-hotels-one-month.mp4)
- [曼谷天际线沙盘 · 利润版](https://garylxasln1106-sudo.github.io/bangkok-skyline/skyline.html)
- [普吉岛天际线沙盘 · 利润版](https://garylxasln1106-sudo.github.io/bangkok-skyline/phuket/)
- [新加坡天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/singapore/)（[效果图](singapore/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/singapore/singapore-hotels.xlsx)）
- [巴厘岛天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/bali/)（[效果图](bali/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/bali/bali-hotels.xlsx)）
- [胡志明市天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/hochiminh/)（[效果图](hochiminh/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/hochiminh/hochiminh-hotels.xlsx)）
- [河内天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/hanoi/)（[效果图](hanoi/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/hanoi/hanoi-hotels.xlsx)）
- [芽庄天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/nhatrang/)（[效果图](nhatrang/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/nhatrang/nhatrang-hotels.xlsx)）
- [富国岛天际线沙盘](https://garylxasln1106-sudo.github.io/bangkok-skyline/phuquoc/)（[效果图](phuquoc/stills/) · [酒店底表](https://garylxasln1106-sudo.github.io/bangkok-skyline/phuquoc/phuquoc-hotels.xlsx)）

视频：英文配音，中英字幕，1920 × 1080，30 fps，162.5 秒。

沙盘于 2026-11-06 经用户明确授权，替换为含经营数据的公开利润版：323 家已定位酒店，保留 P1–P4 分级、具体房价、2024 全年利润及 2026 年 1–8 月利润。原版不含 2025 年利润；两个利润字段的时间口径不同。数据沿用原始版本，不代表实时经营数据。点击酒店标签或从“酒店清单”选择酒店即可查看。

## 后续增加作品

1. 视频放在 `media/`，封面放在 `library/previews/`。文件名使用稳定的英文小写和短横线。
2. 复制 `videos/thailand-bd-focus/index.html` 为新视频播放页，修改标题、资源路径、章节、文稿与分享元数据。
3. 在 `library/works.js` 增加作品条目。分类可用 `video`（视频剪辑）、`training`（内部培训）、`interactive`（交互工具）、`other`（其他作品）；一个作品可以同时属于多类。
4. 提交至 `main` 后 GitHub Pages 自动发布。保留现有 URL，避免已分享的链接失效。

目录分类不提供访问限制。此站点及视频为公开访问，上传前应选择适合公开分享的版本。视频规模增大时，可保留 Pages 播放页，将视频文件转移到专业视频托管服务，仅更新播放地址。

普吉岛沙盘自带全部资源，放在 `phuket/`（地形高程来自 AWS Terrain Tiles，地图数据 © OpenStreetMap 贡献者，图片署名见各地标卡片）；2026-11-07 经用户确认公开含 P 级、房价和利润的版本，口径与曼谷利润版相同。

2026-12-27：两个沙盘换成用 Blender 重建的真实颜色版（`assets/city3d.js` 是绘制程序，`city3d.json` 是楼、路、树的数据）。地面、海水和屋顶颜色取自 Copernicus Sentinel-2 卫星影像（经处理）；楼的轮廓和道路 © OpenStreetMap 贡献者；没有登记的楼高、多数外墙颜色和窗户是按类型估计的。

2026-12-27：新增新加坡、巴厘岛和越南四地（胡志明市、河内、芽庄、富国岛），经用户要求公开。每个城市自成一个文件夹，自带全部资源；`stills/` 里是 Blender 效果图。这六个沙盘只有城市，还没有酒店。

- 地形：AWS Terrain Tiles。楼、路和海岸线：© OpenStreetMap 贡献者（ODbL）。缺的房子用 Overture Maps 补上（Google Open Buildings，CC BY 4.0；Microsoft ML Buildings，ODbL），它们是卫星识别的轮廓。
- 地面、海水和屋顶颜色：Copernicus Sentinel-2 卫星影像（经处理）。
- 地标照片来自 Wikimedia Commons，作者和许可写在每张卡片里。
- 没有登记的楼高、多数外墙颜色、窗户、树、车和船是估计或示意的；胡志明市堤岸、新平一带缺房屋数据，看起来比实际空。

2026-12-31：六个城市各加一份酒店底表（`<城市>/<城市>-hotels.xlsx`），经用户要求公开。P 级和负责 BD 两列是空的，没有价格，也没有收电话、邮箱和联系人。

- 新加坡：酒店执照局登记名单（data.gov.sg「Hotels」，Open Data Licence），地址、官网和星级来自 OpenStreetMap。
- 巴厘岛和越南四地：全部来自 OpenStreetMap，不是官方名单；房间数和星级大多没有填，也可能有已经停业的。
- 来自 OpenStreetMap 的部分 © OpenStreetMap 贡献者，按 ODbL 许可提供。

原曼谷沙盘资源与图片署名保留在 `skyline.html`、`assets/`、`img/`、`photos/`。原页面位于同级路径，避免相对资源地址变化。
