# MineCGS · 重见校园

[开始漫游](https://minecgs.com/) · [校园地图](https://minecgs.com/#map) · [建造清单](https://minecgs.com/#list) · [安装指南](https://minecgs.com/install.html)

这是学生自发发起的广东碧桂园学校 Minecraft 复刻项目，与学校官方无关。模型按一米两格制作。进度按已核实的清单项统计，未核实的内饰不计入完成量。

## 发布和预览

官网源文件在 `flight/`，Atlas 客户端在 `atlas/`。向 `main` 推送后，GitHub Actions 校验影片与模型，只把允许的静态文件装入 Pages。仓库根目录的旧网页留作迁移参考，不参与发布。

从仓库根目录执行以下命令，使用 Python 3.10 以上版本和一个空的输出目录。

```sh
python tools/flight/site.py --out _site
python -m http.server 47367 --bind 127.0.0.1 --directory _site
```

访问 [本机官网](http://127.0.0.1:47367/)。本机只加载打包的地图。支持 WebGPU 的浏览器可以查看三维地图，其余浏览器使用平面图。

## 更新漫游

首页优先加载 Atlas 的正门近景，进入后再补齐全校。无法使用 WebGPU 时，兼容播放器会先验证首段影片，再按滚动位置加载后续片段。`?render=film` 仍会预载整部影片，`?render=still` 可直接静态阅读。

两版影片各有 2,550 帧，按每秒 60 帧索引。每段包含 30 帧，每 10 帧一个关键帧。两个播放器共用这些独立的 MP4 和对应索引。仅在重新拍摄时才需要原片和 FFmpeg。把版本匹配的 `wide.mp4`、`tall.mp4` 和同名索引放到本机 `flight/media/`，运行 `python tools/flight/segments.py`。程序直接封装已有 H.264 帧并逐段核对。一起更新索引、引用的片段、静帧和相机投影。

## 地图

- [地图子域名](https://map.minecgs.com/) 和官网弹窗共用 Pages 的 Atlas 客户端。地图打开后检查服务器的版本号，可见时每 30 秒复查。新数据校验通过后原位切换，保留视角。
- 服务不可用时，继续使用 `atlas/edition/` 内标有日期的三维快照。平面图与漫游影片也有各自的制作日期。Cloudflare 仅跳转地图根路径和 /index.html，保留查询参数。/atlas/data/ 仍指向烘焙服务器，允许官网跨域读取。
- [初中楼与 AP 楼](https://minecgs.com/#west)、[高中楼](https://minecgs.com/#senior)和[东操场](https://minecgs.com/#track)提供对应的地图入口。机位和双语名称在 `atlas/camera.js`，消息接口在 `flight/ui.js`、`atlas/app.js` 和 `atlas/plan.js`。
- 要手动更新网站的备用快照，先等所有分区完成光照处理，再执行 `python tools/flight/site.py --export-atlas <数据目录> YYYY.MM.DD`。导出完成后，在装有 `sharp` 的 Node 环境中运行 `node tools/flight/opening.cjs`，从当次导出的数据生成首屏文件并更新清单。未生成时会使用完整模型启动。只提交导出清单引用的文件。可用 `python tools/flight/site.py --list` 核对网页文件列表。
- `tools/atlas/` 保留项目自编的服务端处理与相机源码。线上渲染进程和 GitHub Pages 分开部署。服务器安装包、依赖、私有基准、原始存档及本机拍摄和测试环境不随网站分发。
