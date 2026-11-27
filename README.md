# 3D 仿真车模 Demo

桌面 Chrome 中的简化左舵车模。可拖动旋转、滚轮缩放，并通过点击或中文语音控制驾驶位车窗、驾驶位车门和后备箱。点击切换开关状态；语音设置目标状态。两种入口共用同一份车况状态。

## 环境与配置

- Node.js 26、桌面 Chrome、麦克风和网络。
- 在项目根目录创建 `.env`，填入 `DeepSeek_API_KEY=你的密钥`。密钥只供本地后端读取，勿提交 `.env`。
- 首次运行执行 `npm install`。

## 启动方式

在项目根目录打开两个终端：

```bash
# 终端 1：语音转写服务，监听 127.0.0.1:3001
npm run server
```

```bash
# 终端 2：前端开发服务
npm run dev
```

用桌面 Chrome 打开第二个终端输出的本地地址。开发页面通过 Vite 将 `/api` 请求转发到 Express。麦克风需要浏览器授权；本地 `localhost` 地址可用于开发测试。

在车模区域按住左键拖动可旋转，滚轮可缩放，“重置视角”恢复初始角度。单击驾驶位车窗、车门或后备箱可切换状态。语音控制时，点击录音按钮开始，说出如“打开车窗”的固定中文指令，再次点击按钮结束；页面显示识别文字，匹配指令后直接驱动车模。刷新页面会使三个部件恢复关闭。

## 构建与测试

```bash
npm run build
npm run test:p0
npm run test:p1
npm run test:p2
npm run test:p3
npm run test:p4
```

P0 检查服务与音频接口，P1 检查 3D 视角，P2 检查鼠标车控，P3 检查语音转写与解析，P4 检查两种入口的集成。自动化浏览器测试使用 Chrome 假麦克风和可控转写响应；真实语音与视觉验收见[全量回归清单](acceptance/full-regression-checklist.md)和[测试结论](acceptance/full-regression-results.md)。

## 代码结构

```text
.
├── .env.example                 # 服务端密钥配置示例
├── index.html                   # 页面结构和车模容器
├── package.json                 # 依赖与运行命令
├── vite.config.ts               # 前端开发服务及 API 代理配置
├── src/
│   ├── main.ts                  # 页面入口、录音转写及车控接线
│   ├── carScene.ts              # 车模、视角、点击命中与动画
│   ├── carState.ts              # 唯一车况状态
│   ├── voiceCommand.ts          # 中文固定词表解析
│   └── style.css                # 页面样式
├── server/
│   └── index.js                 # 音频校验与 DeepSeek ASR 转发
├── tests/                       # P0～P4 自动化测试
├── docs/                        # 需求、架构、实施和总测试计划
└── acceptance/                  # 阶段验收与全量回归记录
```

浏览器录音在内存中转换为 16 位 PCM WAV；后端转发至 DeepSeek ASR，录音不写入仓库。首版不连接真实车辆，也不保存刷新前的车况。
