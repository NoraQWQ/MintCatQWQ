/* Newest first. Keep previous entries when adding a release. */
globalThis.PCPGameNews=Object.freeze({
  '2.7.3':[
    ['刺刺耳皮丘判闪','按闪光皮卡丘亲代预测。蛋位右侧的「★ 闪」表示普通百变怪就够，「N阶闪百」表示所需的最低阶位，金色表示当前已达标。','mystery-egg'],
    ['闪百加成蛋位','另列未来 5 万颗内第一颗靠闪百加成才会闪的刺刺耳皮丘。与当前预测重合时只显示一次。换闪百请在产蛋前完成。','mystery-egg'],
    ['地下通道','晶洞透视的模拟层数默认改为 420 层。已手动保存的层数保持不变，今日和明日规划都沿用当前设置。','explorer-kit'],
    ['脚本版培育屋','蛋闪预测优先使用游戏本地规则，减少在手机端卡在「正在读取培育屋」的情况。','mystery-egg']
  ],
  '2.7.2':[
    ['孵蛋序列直显阶位','蛋闪预测移除 7 个闪百档位按钮，表格中各格直接显示所需最低异色百变怪阶位（0阶闪百至 6阶闪百，代表该阶及以上可出闪，金色表示当前培育屋已达标）；无需放闪百即可出闪的蛋位仍保持「★ 闪」显示。','mystery-egg'],
    ['基拉祈独立入口','基拉祈不再放在「辅助精灵」下级分组中，现已直接列在「辅助精灵」按钮旁，点开即可查看未来 10 次许愿与各阶奖池。','mystery-egg'],
    ['交换目标一键筛选','交换「发布前预测」移除逐个选目标的下拉框，改为按「图鉴未解锁」与「已解锁但未拥有」自动汇总同档目标及仓库最优挂出方，点目标卡片可展开全部候选；「挂出方排行」同步支持按「已解锁但未拥有」筛选。','friend-ball'],
    ['统一插件名称','朋友版扩展名称与安装包统一为「薄荷猫QWQ」，升级后浏览器扩展列表与本地包命名保持一致。','icon48']
  ],
  '2.7.1':[
    ['更新方式','电脑端可选择原插件文件夹，备份后覆盖。安卓手机下载 ZIP，iOS 下载 JS 并导入用户脚本管理器；修复手机桌面快捷方式（PWA 独立窗口）下点不开更新页的问题。','rare-candy'],
    ['独立下载','电脑安装包已移除旧的 iOS 脚本生成组件，修复 Windows 安全中心告警。新版直接下载发布时构建的脚本并校验文件。若系统已拦截旧文件，请保留拦截。','explorer-kit'],
    ['新版提醒','扩展检测到签名有效的新版时会弹窗提醒。同一版本只提醒一次，也可随时点右上角下载箭头。','heart-mail'],
    ['地下通道提速','修复「快速规划」在 96%「复核双至尊起点与克制队伍」阶段重复试算大量劣势低层起点导致长时间卡顿的问题，并补充实时复核进度显示。','geode-mega']
  ],
  '2.7.0':[
    ['自动暂停','「规划今日」和「规划明日」的候选验证默认连续 5 分钟收益未提升就暂停，可改选「不限时」。','explorer-kit'],
    ['继续计算','暂停后可保存当前最优方案，点「继续计算」从原进度接着搜，重新计时 5 分钟。刷新前记得保存方案，搜索进度只保留在当前页面。','geode-mega'],
    ['搜索提速','提前排除队员冲突和收益上限不足的排程。验证时显示已搜状态数、搜索速度、当前最优收益和距上次提升的时间。','rare-candy']
  ],
  '2.6.6':[
    ['培育屋','同步游戏 0.6.41 的辅助效果和锁定时间。基拉祈可独立许愿，支持预览 0 至 Ⅴ 阶未来 10 次奖励。宝可梦币改用 ₽，全蛋即孵只显示文字。','mystery-egg'],
    ['精英模拟','按新难度计算胜率。多核复测提前加载规则，同一轮计算复用队伍数据。','versus'],
    ['捕获预测','脚本版已按新规则忽略旧存档中失效的大师球。','friend-ball']
  ],
  '2.6.5':[
    ['精英模拟全面提速','重构精英隔离引擎运行时缓存与轻量战斗快照，并新增常驻多核 Worker 并行复测池，传说精英、精英联盟、世界首领、传说团体战、糖果工厂、宝可方块与对战塔全模式计算大幅提速，结果与原引擎逐场完全一致。','versus'],
    ['油猴脚本捕获 k 值','为 .user.js 脚本版新增纯 JS 捕获 k 值直算路径，电脑端油猴与 iOS 脚本均不再依赖 Worker/iframe 沙箱，不受站点 CSP 拦截即可秒开查看捕获 k 值。','friend-ball'],
    ['更新公告体验优化','公告弹窗加宽并默认定位到顶部展示，点击弹窗外空白区域即可直接关闭。','explorer-kit']
  ],
  '2.6.4':[
    ['捕获 k 值','优化成人能看得懂的界面：默认吃金莓并将金莓改为图标；阿尔宙斯、异色神兽、每日团闪、普通神兽、游走神兽排成两行按需开关（默认只开阿尔宙斯与异色神兽）；直接显示还剩第几球抓到，下方小字列出 k 与判定门槛，右侧对应显示可抓目标及需不需金莓。','friend-ball'],
    ['脚本版读取与提示','脚本版改用内存直读本地规则文件，避免部分站点安全策略拦截；电脑端若误装 iOS 脚本版导致沙箱受限，会明确提示改用扩展 ZIP 版。','explorer-kit']
  ],
  '2.6.3':[
    ['离线预测提速','隔离模拟引擎新增纯运行时缓存与分片步进，对战塔与糖果工厂快速预测大幅提速，完整 8 小时离线模拟更快且与游戏逐帧结果保持一致。','explorer-kit'],
    ['基拉祈许愿预测','培育屋「辅助精灵」将基拉祈移至首位，直接展示 0–Ⅵ 阶未来 10 次许愿结果（含异色蛋具体宝可梦与各阶晶洞），奖池概率表收于下方可随时展开。','mystery-egg'],
    ['公告按系列合并','同一小版本系列（如 v2.6.0–v2.6.3）的优化与修复统一归入同一个展开栏下查看。','friend-ball']
  ],
  '2.6.2':[
    ['修复杀软误报','清理离线模拟脚本 engine/sim.js 中已废弃的旧版源码字符串替换兼容代码，修复 Windows Defender 机器学习启发式误报（Trojan:Script/Wacatac.C!ml），离线预测与捕获 k 值功能保持不变。','friend-ball']
  ],
  '2.6.1':[
    ['地下通道配队','修复规划明日或借用好友宝可梦时可能同时编入两只 Mega 宝可梦的问题，并同步补齐单队最多一只阿尔宙斯的校验。','geode-mega'],
    ['规划进度与提速','修复拟合楼层与比较稀缺队员期间进度条停在 0% 的问题，改为按校准、拟合、定价与分支补全实时平滑推进，同时减少待抽全矿道场景的重复试算。','explorer-kit'],
    ['界面与透视排版','「高战 · 定价」「低战 · 积分」与「省时折算」排为一行且省时折算靠右；晶洞透视移除黄色高层合并提示条，并将透视趟数、模拟层数移至标题同行，支持直接点击输入框用键盘修改。','geode-legendary'],
    ['培育屋表格','修复辅助精灵表格在手机或较矮插件窗口下滚动到底仍显示不全的问题。','mystery-egg']
  ],
  '2.6.0':[
  [
    "地下通道",
    "高战按定价选队，优先至尊、传说。低战按积分选队，至尊、传说、神奇糖果分值可调。支持保存方案和候选验证，最优只针对已验证的候选。",
    "explorer-kit"
  ],
  [
    "捕获与界面",
    "修复 iOS 捕获 k 值操作，刷新时保留旧结果和筛选。辅助精灵表格可横向滑动。",
    "friend-ball"
  ],
  [
    "培育屋与性格",
    "刺刺耳皮丘跟随百变怪档位显示判闪率。忽略成品仅隐藏正面加成超过 10% 的宝可梦。",
    "friend-ball"
  ],
  [
    "精英与对战塔",
    "只模拟当前难度。对战塔沿用游戏楼层队伍，包含 201 层起逐步增加的异色对手。",
    "friend-ball"
  ]
],
  '2.5.1':[
    ['捕获 k 值','抓齐全部游走神兽后，列表自动略过只能捕获游走神兽的节点，向后补足可用节点。其他首领的 k 值、垫投数和金莓提示保持不变。','friend-ball']
  ],
  '2.5.0':[
    ['捕获 k 值','训练家卡片上点「捕获 k 值」，查看下一投能抓哪些首领、还需垫几投、是否需要金色蔓莓果。游走神兽也计入同一序列，背包有大师球时会提示自动消耗。','friend-ball'],
    ['离线预测','右侧按钮沿用原来的刷新流程。查看预计捕获时间，或试算对战塔和糖果工厂能到达的最高层。','explorer-kit'],
    ['精英配队','模拟前核对游戏规则，用游戏战斗引擎复测。传说和超级团体战可展开全档规划，优先试算异色、普通，再看精英各档。保留稳定和速杀，支持查看上阵记录。','versus'],
    ['培育屋','辅助精灵和道具改为可点图标。可对比各阶效果、晶洞概率、基拉祈许愿和搭配。异色寄养经验按五倍计算，蛋闪倍率可自动跟随百变怪或手动选择。','mystery-egg'],
    ['地下通道','晶洞透视计入 250 层起的至尊概率变化。候选验证优先补算高层路线，进度条下显示已找到的高层至尊方案。','geode-mega']
  ],
  '2.4.1':[
    ['候选验证续算','暂停后点「继续计算」，沿用开始时的仓库、矿道、时间和搜索进度。升级、捕捉、开晶洞或游戏日变化都不会打断续算。','geode-legendary'],
    ['派遣提醒','新派遣、召回或收回队伍后需要重新规划。出发前请核对时间和队员。刷新前可保存方案，搜索进度仅在本页保留。','explorer-kit'],
    ['星桃果图标','顶部的闪光剩余次数、果效时间和库存，以及路闪的倍率按钮都换成了星桃果图标。','icon48']
  ],
  '2.4.0':[
    ['地下通道','今天的派遣用完即可规划明日。可以保存五份方案，候选验证支持暂停、查看和继续计算。','explorer-kit'],
    ['图鉴与性格','六项种族值改用彩色条对比，性格页可隐藏正面加成已达 20% 的成品。训练家昵称补上编号。','icon48'],
    ['路闪与进阶','天气、时段和树果改用图标，结果行显示章节背景。','rainbow']
  ],
  '2.3.1':[
    ['图鉴标记','普通个体和异色个体分别用青色、金色光圈表示持有状态。','friend-ball'],
    ['图鉴技能','可查看当前有效招式的命中率、异常效果和连击威力，过滤禁用和未生效的招式。','versus']
  ],
  '2.3.0':[
    ['图鉴和路闪','点开卡片查看种族值和技能，支持单项排序和筛选已解锁但未持有的个体。','friend-ball'],
    ['培育屋和特殊相遇','可试算刺刺耳皮丘，计入排队蛋和果效。点特殊宝可梦图标查看刷取时间。','mystery-egg'],
    ['队伍与进阶','性格、家族、交换和精英换用卡片。精英组队可同步禁招。','versus'],
    ['离线预测','减少对战塔重复筛选，修正对战塔和糖果工厂结束时间。','explorer-kit']
  ],
  '2.2.1':[
    ['地下通道','修正借用好友宝可梦时少算一只主力的问题。出发核对计入地区异色图鉴、借用异色和禁招变化。','geode-rare'],
    ['离线预测','核对版本后复用本机规则，缩短重复预测的等待时间。','explorer-kit']
  ]
});
globalThis.pcpRenderNews=function(host,icon,current){
  const news=globalThis.PCPGameNews;
  const activeVer=current||(typeof chrome!=='undefined'&&chrome.runtime?.getManifest?chrome.runtime.getManifest().version:Object.keys(news)[0]);
  const makeIcon=typeof icon==='function'?icon:name=>{
    const img=document.createElement('img');
    img.src=chrome.runtime.getURL('icons/'+name+'.png');
    img.alt='';
    return img;
  };
  function fill(parent,version){
    for(const [heading,body,name] of news[version]||[]){
      const row=document.createElement('section'),b=document.createElement('strong'),p=document.createElement('p');
      b.textContent=heading;p.textContent=body;
      row.append(makeIcon(name),b,p);
      parent.append(row);
    }
  }
  fill(host,activeVer);
  const older=Object.keys(news).filter(x=>x!==activeVer);
  if(!older.length)return;
  const archive=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='历史公告';
  archive.append(summary);host.append(archive);
  let active;
  archive.ontoggle=()=>{
    if(!archive.open){if(active)active.open=false;return}
    if(archive.childElementCount>1)return;
    for(const version of older){
      const item=document.createElement('details'),label=document.createElement('summary');
      label.textContent='v'+version+'　'+news[version][0][0];
      item.append(label);
      item.ontoggle=()=>{
        if(!item.open){while(item.childElementCount>1)item.lastChild.remove();return}
        if(active&&active!==item)active.open=false;
        active=item;
        if(item.childElementCount===1)fill(item,version);
      };
      archive.append(item);
    }
  };
};
