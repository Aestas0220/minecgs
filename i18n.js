(function () {
  "use strict";
  // Keys retain the original Chinese copy; text nodes preserve icons and emphasis.
  var english = {
    "友情链接": "Friends",
    "GCGS 校园论坛": "GCGS campus forum",
    "下滑": "Scroll",
    "MineCGS —— 以 1:2 比例在 Minecraft 中严谨复刻广东碧桂园学校校园的学生自发项目。": "MineCGS is a student-led project faithfully recreating the campus of Guangdong Country Garden School (GCGS) in Minecraft at a 1:2 scale.",
    "跳至项目简介": "Skip to project overview",
    "MineCGS 首页": "MineCGS home",
    "切换深浅色模式": "Toggle light and dark mode",
    "切换为浅色模式": "Switch to light mode",
    "切换为深色模式": "Switch to dark mode",
    "主导航": "Main navigation",
    "首屏": "Home",
    "简介": "About",
    "进度": "Progress",
    "加入": "Join",
    "广东碧桂园学校": "Guangdong Country Garden School",
    "Minecraft 复刻企划": "Minecraft Reconstruction",
    "语言": "Language",
    "浏览档案": "Explore the project",
    "下载进服包": "Download modpack",
    "加入我们": "Join us",
    "Modrinth 轻量包（约 324KB）：拖入 PCL 等 Java 版启动器，自动安装 MC 26.2 + Fabric 0.19.5 与全部模组、配置和服务器地址": "Lightweight Modrinth pack (about 324KB): import it into a Java Edition launcher such as PCL to automatically install MC 26.2, Fabric 0.19.5, all mods, settings and the server address.",
    "MineCGS-进服包-MC26.2-Fabric0.19.5.mrpack": "MineCGS-Modpack-MC26.2-Fabric0.19.5.mrpack",
    "项目简介": "Project overview",
    "学生共建": "Built by students",
    "把母校建进 Minecraft": "Recreating our school in Minecraft",
    "MineCGS 是一项始于 2024 年 9 月的校园建筑复刻工程：以": "MineCGS is a campus architecture reconstruction project that began in September 2024. It faithfully recreates Guangdong Country Garden School in Minecraft at a ",
    "1:2 比例": "1:2 scale",
    "在 Minecraft 中严谨重建广东碧桂园学校，两格方块对应现实中的一米。项目起源于一次突发奇想，2026 学年重启后持续推进。": ", with two blocks representing one metre in real life. Born from a spontaneous idea, the project resumed in the 2026 academic year and continues to develop.",
    "建模以 Google Earth 高清卫星图为底图，投射到超平坦地形上作为平面基准；其余数据来自现场测绘——拍照、量取尺寸，记录每栋建筑的轴线、层高与立面做法，再逐块在 Minecraft 中对齐。": "High-resolution Google Earth satellite imagery is projected onto superflat terrain to establish the plan reference. The remaining data comes from on-site surveys: taking photographs, measuring dimensions, and recording each building's grid lines, floor-to-floor heights and facade construction, then aligning them block by block in Minecraft.",
    "1:2 的尺度意味着持续的换算与取舍，也让许多平日被忽略的细节进入记录——不同年代翻新留下的墙面色差、连廊的宽度、台阶的高度。这座校园的形体与它的细节，都将在 Minecraft 中被一并留存。": "Working at a 1:2 scale involves constant conversion and trade-offs. It also brings often-overlooked details into the record: differences in wall colour left by renovations from different periods, corridor widths and step heights. Both the campus's forms and its details will be preserved in Minecraft.",
    "本项目由学生自发发起，与学校官方无关。": "This is an independent, student-led project and is not affiliated with the school administration.",
    "复刻比例": "Reconstruction scale",
    "项目规格": "Project specifications",
    "当前版本": "Version",
    "服务端": "Server software",
    "建造工具": "Building tools",
    "当前进度": "Current progress",
    "地图预览": "Map preview",
    "地图展示当前的校园模型，包含尚未核实的区域。拖动可旋转视角，滚轮可缩放。若右键与浏览器手势冲突，可按住 Alt 和鼠标左键拖动。": "Explore the campus model, including areas still awaiting verification. Drag to rotate and scroll to zoom. If your browser uses right-click gestures, hold Alt and drag with the left mouse button to rotate.",
    "全屏预览地图": "View map in fullscreen",
    "全屏预览": "Enter fullscreen",
    "退出全屏预览": "Exit fullscreen map preview",
    "退出全屏": "Exit fullscreen",
    "MineCGS 校园地图预览": "MineCGS campus map preview",
    "在新窗口打开地图": "Open the map in a new window",
    "。": ".",
    "建造进度": "Build progress",
    "校园主体框架已建成。清单各项等权，内饰和未经核实的部分均计为未完成。": "The main campus structures are in place. Each checklist item counts equally. Interiors and unverified details count as incomplete.",
    "整体建造进度": "Overall construction progress",
    "建造清单": "Checklist",
    "已完成 12 / 24 项": "12 of 24 complete",
    "按状态筛选建造清单": "Filter the construction checklist by status",
    "全部": "All",
    "已完成": "Completed",
    "未完成": "Incomplete",
    "待细化": "Details pending",
    "待核实": "Unverified",
    "正门 · 门楼与进出栏杆": "Main gate · gatehouse and barriers",
    "行政楼 · 东西两翼外立面": "Administration building · wing façades",
    "小学部 · 钟楼与架空层": "Primary school · clock tower and open ground floor",
    "小学部 · 球场与游乐区布局": "Primary school · court and playground layout",
    "少年宫 · 弧廊与退台轮廓": "Youth activity centre · curved gallery and stepped façade",
    "国际高中楼 · 中庭弧形天桥": "International high school · curved atrium bridge",
    "东操场 400 米、西操场 200 米跑道": "Running tracks · 400 m (east) and 200 m (west)",
    "星月山 · 牌坊与环山步道走向": "Xingyue Hill · gateway and main trail route",
    "幼儿园 · 蓝顶主楼与庭院布局": "Kindergarten · blue-roofed building and courtyard layout",
    "初中部 · 北翼与楼前广场布局": "Junior secondary school · north wing and forecourt layout",
    "国际高中楼 · 两翼与钟塔外形": "International high school · wings and clock tower exteriors",
    "AP 楼 · 拱窗与弧廊": "AP building · arched windows and curved gallery",
    "体育馆与游泳馆 · 外立面": "Sports hall and swimming complex · exteriors",
    "学生宿舍与餐厅 · 外立面": "Student dormitories and dining hall · exteriors",
    "教职工宿舍 · 外立面": "Staff residences · exteriors",
    "明日之星广场、校道与雨棚": "Rising Star Plaza, campus roads and covered walkways",
    "星月山 · 田园与拓展基地": "Xingyue Hill · school farm and outdoor activity centre",
    "校外街巷、河道与跨河桥": "Surrounding streets, river and bridge",
    "歌剧院 · 外立面与广场": "Opera house · exterior and plaza",
    "星月山亭址与西北山体高程": "Xingyue Hill pavilion site and north-west hill elevations",
    "周边住宅 · 层数与背立面": "Nearby housing · storey counts and rear façades",
    "各学部 · 教室与走廊内饰": "All school divisions · classroom and corridor interiors",
    "少年宫 · 退台尺寸与教室分隔": "Youth activity centre · setback depths and classroom layout",
    "行政楼、宿舍与餐厅 · 内饰": "Administration building, dormitories and dining hall · interiors",
    "与我们一起建造": "Build with us",
    "测绘、建模、归档，每个环节都缺人。": "Surveying, modelling and archiving: help is needed at every stage.",
    "参与方式": "How to take part",
    "申请主要看": "Applications are assessed mainly on ",
    "建筑功底": "building skills",
    "或": " or ",
    "相关经验": "relevant experience",
    "，发几张自己的作品照片即可。": ". Simply send a few photographs of your own work.",
    "若您拥有激光雷达、无人机等设备可辅助勘测，也欢迎与我们联系。": "If you have equipment such as LiDAR scanners or drones that could help with surveying, we would also welcome hearing from you.",
    "加入前我们会简单聊聊，双方都觉得合适再给管理员权限。": "Before you join, we will have a brief chat. Administrator permissions will be granted once both sides feel it is a good fit.",
    "联系方式": "Contact",
    "微信账号": "WeChat ID",
    "开源致谢": "Open-source credits",
    "寒蝉锦书宋": "Chill JinshuSong",
    "本站使用的开源项目": "Open-source projects used on this site",
    "地图预览引擎": "Map preview engine",
    "下载前须知": "Before you download",
    "本进服包仅供课余时间游玩。因上课时间游玩、在校园内违规使用电子产品等行为所导致的一切后果，概不负责。": "This modpack is intended for use outside class time only. The project accepts no responsibility for any consequences of playing during lessons, using electronic devices in violation of school rules, or similar conduct.",
    "请阅读以上须知，3 秒后可确认": "Please read the notice above. Confirmation unlocks in 3s.",
    "请阅读以上须知，{seconds} 秒后可确认": "Please read the notice above. Confirmation unlocks in {seconds}s.",
    "倒计时结束，现在可以确认下载": "You can now confirm the download.",
    "取消": "Cancel",
    "我已知晓，下载mrpack": "I understand · Download mrpack",
    "我不知道如何安装 mrpack": "I don't know how to install an mrpack",
    "查看安装教程": "Installation guide"
  };
  Object.assign(english, window.MineCGSPageTranslations || {});
  var language = "zh";
  var root = document.documentElement;
  var textEntries = [], attributeEntries = [];
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  var node;
  while ((node = walker.nextNode())) {
    if (!node.parentElement || node.parentElement.closest("script, style, svg, .language-switch")) continue;
    var source = node.nodeValue.trim();
    if (Object.prototype.hasOwnProperty.call(english, source)) {
      textEntries.push({ node: node, source: source, original: node.nodeValue });
    }
  }
  ["aria-label", "title", "download"].forEach(function (name) {
    document.querySelectorAll("[" + name + "]").forEach(function (el) {
      var source = el.getAttribute(name);
      if (Object.prototype.hasOwnProperty.call(english, source)) attributeEntries.push({ el: el, name: name, source: source });
    });
  });
  var description = document.querySelector('meta[name="description"]');
  if (description) attributeEntries.push({ el: description, name: "content", source: description.content });
  var choices = Array.prototype.slice.call(document.querySelectorAll(".language-switch__choice"));
  var group = document.querySelector(".language-switch");
  function t(source, parameters) {
    var value = language === "en" && Object.prototype.hasOwnProperty.call(english, source) ? english[source] : source;
    return value.replace(/\{(\w+)\}/g, function (match, key) { return parameters && parameters[key] !== undefined ? parameters[key] : match; });
  }
  function setLanguage(next, announce) {
    language = next === "en" ? "en" : "zh";
    root.lang = language === "en" ? "en" : "zh-CN";
    textEntries.forEach(function (entry) { entry.node.nodeValue = language === "en" ? t(entry.source) : entry.original; });
    attributeEntries.forEach(function (entry) { entry.el.setAttribute(entry.name, t(entry.source)); });
    document.querySelectorAll(".hero__school-compact").forEach(function (el) { el.textContent = language === "en" ? "GCGS" : "广东碧桂园学校"; });
    choices.forEach(function (choice) {
      var selected = choice.getAttribute("data-language") === language;
      choice.setAttribute("aria-checked", selected ? "true" : "false");
      choice.tabIndex = selected ? 0 : -1;
    });
    if (group) group.setAttribute("aria-label", t("语言"));
    try { localStorage.setItem("gcgs-language", language); } catch (e) {}
    if (announce) document.dispatchEvent(new CustomEvent("minecgs:languagechange", { detail: { language: language } }));
  }
  choices.forEach(function (choice, index) {
    choice.addEventListener("click", function () { setLanguage(choice.getAttribute("data-language"), true); });
    choice.addEventListener("keydown", function (e) {
      var next;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % choices.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index + choices.length - 1) % choices.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = choices.length - 1;
      else return;
      e.preventDefault();
      setLanguage(choices[next].getAttribute("data-language"), true);
      choices[next].focus();
    });
  });
  window.MineCGSI18n = { t: t, setLanguage: setLanguage, getLanguage: function () { return language; } };
  var saved;
  try { saved = localStorage.getItem("gcgs-language"); } catch (e) {}
  var preferred = (navigator.languages && navigator.languages[0]) || navigator.language || "zh";
  var initial = saved === "zh" || saved === "en" ? saved : (/^zh(?:-|_|$)/i.test(preferred) ? "zh" : "en");
  setLanguage(initial, false);
})();
