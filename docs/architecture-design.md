# 3D 仿真车模 Demo 架构设计

## 1. 设计依据与结论

本设计以 [需求文档](./requirement.md) 和 [测试计划](./test-plan.md) 为准，覆盖桌面 Chrome、简化左舵车模、驾驶位车窗与车门及后备箱、点击切换、点击开始、再次点击结束的中文语音控制。首版不连接真实车辆，不增加其他可控部件或自由对话能力。

**推荐方案：**前端采用 Vite + TypeScript + 原生 DOM + Three.js；后端采用 Node.js + Express，仅负责安全地转发录音到 DeepSeek ASR 并返回转写文本；前端用固定词表解析文本。三维点击和语音命令只产生操作意图，由同一个车况状态模块执行。无需 React、数据库、物理引擎、聊天大模型或额外语音服务订阅。

## 2. 技术选型

| 领域 | 方案 | 优点 | 代价与限制 | 结论 |
| --- | --- | --- | --- | --- |
| 前端 | Vite + TypeScript + 原生 DOM | 依赖少，适合单页面 Demo，状态流可明确设计 | UI 规模变大后需要自行管理 DOM 更新 | **推荐**；Vite 官方提供 `vanilla-ts` 模板 [来源](https://vite.dev/guide/)。 |
| 前端备选 | React + Vite | UI 复杂时有成熟的组件与状态组织方式 | 本项目只有少量控件，引入组件生命周期与渲染桥接 | 首版不采用。 |
| 3D | Three.js | 场景、相机、几何体、Raycaster 和 OrbitControls 都可直接满足需求 | 需要自行组织车模层级和动画 | **推荐**。[场景基础](https://threejs.org/manual/pages/creating-a-scene.html)、[Raycaster](https://threejs.org/docs/pages/Raycaster)、[OrbitControls](https://threejs.org/docs/pages/OrbitControls)。 |
| 3D 备选 | React Three Fiber | 与 React 状态结合紧密 | 同时引入 React 和额外 3D 抽象，不符合首版最小实现目标 | 首版不采用。 |
| 车模 | Three.js 基础几何体组合 | 无外部模型依赖，部件层级和转轴可直接控制 | 视觉效果偏简化 | **推荐**，符合“自定义简单模型”。 |
| 车模备选 | Blender 建模并导出 glTF | 外观自由度高 | 增加建模、导出、动画轴和资源管理步骤 | 首版不采用。 |
| 语音转文字 | DeepSeek ASR | 用户已有 DeepSeek API；官方支持中文和一次性上传音频，契合结束录音后识别的流程 | 需要最小后端保护密钥；依赖网络、服务可用性及受支持的音频格式 | **推荐**。[官方 ASR 文档](https://api-docs.deepseek.com/zh-cn/guides/asr/)。 |
| 语音备选 | 浏览器 Web Speech `SpeechRecognition` | 无需自建语音代理 | MDN 标注兼容性有限，部分浏览器会使用远端识别服务，实际可用性由浏览器环境决定 | 若 DeepSeek ASR 在目标环境不可用，再评估。[MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)。 |
| 后端 | Node.js + Express | 仅需一个音频转写入口；可安全保存 API 密钥 | 需启动一个轻量服务 | **推荐**。 |
| 后端备选 | 无后端、浏览器直连 DeepSeek | 少一个服务 | API 密钥会暴露在浏览器，不能作为可交付方案 | 不采用。 |

DeepSeek 的**ASR 接口可以用**，无需再调用 DeepSeek 聊天模型解析指令，也无需订阅另一家模型。官方接口为 `POST /v1/tools/asr`，输入为 `multipart/form-data` 的音频文件，输出包含转写文本；支持 16 位 PCM WAV 或 Ogg Opus、最大 8 MiB、最长 120 秒，且不支持流式转写。[来源](https://api-docs.deepseek.com/zh-cn/guides/asr/)。本设计选择点击开始录音、再次点击结束后一次性上传，恰好匹配该接口。

## 3. 总体结构与数据流

```mermaid
flowchart LR
    Mouse[鼠标点击] --> Pick[3D 命中识别]
    Pick --> Intent[车控意图]
    Mic[点击麦克风开始/结束] --> Capture[浏览器录音]
    Capture --> Proxy[Express 转写入口]
    Proxy --> ASR[DeepSeek ASR]
    ASR --> Proxy --> Transcript[转写文本]
    Transcript --> Parse[固定词表解析]
    Parse --> Intent
    Intent --> State[唯一车况状态]
    State --> Model[3D 部件动画]
    State --> Labels[状态文字]
    Parse --> Feedback[语音结果提示]
```

后端只处理音频转写，不保存车况；车况只存在当前浏览器页面内存中，刷新后重置为全关。鼠标操作不依赖语音服务，后端或网络故障不会影响 3D 查看和点击控制。

### 3.1 模块及接口职责

| 模块 | 对外接口与职责 | 不负责的事情 |
| --- | --- | --- |
| 车模场景 | 创建整车、相机、灯光、可控部件层级；接收每个部件的显示进度 | 不判断语音含义，不保存业务状态 |
| 视角控制 | 接收拖动、滚轮、重置；维护初始相机参数与缩放上下界 | 不改变部件状态 |
| 3D 命中识别 | 根据鼠标位置返回 `window`、`door`、`trunk` 或无目标 | 不直接开关部件 |
| 车况状态 | 接收 `toggle(部件)` 或 `set(部件, 开/关)`；发布目标状态与动画进度 | 不知道操作来自鼠标还是语音 |
| 语音采集 | 首次点击采集、再次点击形成音频；报告待机、聆听、识别中或失败 | 不解析车控指令 |
| 转写代理 | 接收音频、校验格式与大小、附加服务端密钥、调用 ASR、返回文本或错误 | 不判断车况，不持久化录音 |
| 指令解析 | 将转写文本映射为 `set(部件, 开/关)` 或“不支持” | 不使用生成式模型猜测意图 |
| 页面反馈 | 根据状态和识别结果更新状态文字、操作提示 | 不维护第二份车况 |

模块接口保持简短：命中识别只返回部件标识，指令解析只返回目标部件和目标状态，状态模块统一执行操作。这样可独立验证点击精度、40 个语音词表组合及状态一致性。

## 4. 车模与鼠标交互

### 4.1 简化车模结构

整车由车身、车顶、车轮、车窗及车门轮廓、后备箱盖等基础几何体组成。驾驶位位于车头朝向时的左侧。驾驶位车门和后备箱盖各放在独立的旋转父节点下，父节点位于铰链处；车窗玻璃独立放在可上下移动的父节点下。这样模型视觉运动直接对应三个部件状态，不需要物理仿真。

车窗下降后保留窗框内的可点击区域，供再次点击关闭。打开的车门和后备箱盖的可点击面随部件一起运动。可点击区域只覆盖需求中的三个部件，避免把整个车身标为可控。

### 4.2 点击识别规则

1. 鼠标按下时记录屏幕坐标；松开时先判断是否发生了拖动。超过小幅移动阈值时视为视角操作，不执行部件点击。阈值是交互实现参数，不新增产品功能。
2. 对真正的单击，将坐标按画布尺寸换算为 Three.js 标准化坐标，用 `Raycaster.setFromCamera` 发出射线。其交点按距离排序。[来源](https://threejs.org/docs/pages/Raycaster)。
3. 从最近的可见交点向上查找所属车模节点：属于车窗、车门或后备箱则返回对应部件；命中普通车身则不操作。透明或辅助点击面只在相应部件的可见区域参与命中，不能隔着车身“点穿”到背面的部件。
4. 命中识别只发出 `toggle(部件)` 意图；状态模块决定目标状态并启动动画。部件打开后，其可点击区域仍跟随可见部件或保留在窗框处，确保能再次关闭。

相机使用 `OrbitControls` 实现左键旋转和滚轮缩放，禁用平移，设置合理的最小/最大距离与俯仰角；保存初始相机状态供“重置视角”恢复。[来源](https://threejs.org/docs/pages/OrbitControls)。

## 5. 语音识别与命令转换

### 5.1 端到端链路

1. 用户首次点击麦克风按钮后，浏览器申请麦克风权限并采集音频；再次点击后结束本次录音。`getUserMedia` 需安全上下文，开发时可使用 `localhost`，正式访问需 HTTPS，且须由用户授权。[来源](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。
2. 浏览器将本次录音整理为 DeepSeek 支持的 **16 位 PCM WAV**，再上传到本项目后端。选择统一 WAV 格式，避免 Chrome 默认录音容器与 ASR 接口格式不一致；无需引入 FFmpeg。实现阶段应在目标 Chrome 环境验证采样率、声道和文件大小满足 ASR 限制。
3. Express 仅接收本应用发起的音频请求，进行基本格式与大小校验，把文件转发给 DeepSeek ASR，返回转写文本；密钥只放在服务端环境变量中，不写入前端构建产物、仓库或日志。录音不落盘、不持久化。
4. 前端对文本做最小规范化：去掉词间空格和句末标点。按需求的固定词表匹配对象别名与动作词；“降下”映射车窗打开，“升起”映射车窗关闭。只接受完整匹配，不用包含关系或生成式模型推测，以免“打开副驾驶车门”误操作驾驶位车门。
5. 解析成功后发出 `set(部件, 目标状态)`；解析失败显示不支持提示且不改变状态。相同目标状态显示“已处于该状态”。页面同时显示转写文本和执行结果。

### 5.2 失败处理

| 情况 | 页面行为 | 车况行为 |
| --- | --- | --- |
| 麦克风权限拒绝或设备不可用 | 提示无法使用麦克风，语音输入回到可再次尝试的状态 | 不变；鼠标仍可用 |
| 没有录到可识别内容 | 提示未识别到语音 | 不变 |
| ASR 网络、鉴权、限流或服务错误 | 提示识别暂不可用或失败；不暴露服务端密钥或原始内部错误 | 不变；鼠标仍可用 |
| 转写内容不匹配固定词表 | 显示转写文本和“不支持此指令” | 不变 |
| 命令目标状态已达到 | 显示“已处于该状态” | 保持原状态 |

DeepSeek ASR 是一次性转写接口，不能把“聆听”和“识别中”当作实时转写效果；页面在录音期间显示聆听，第二次点击后等待接口返回时显示识别中。[来源](https://api-docs.deepseek.com/zh-cn/guides/asr/)。

## 6. 共享状态与动画

车况状态只保存三个目标布尔值：`windowOpen`、`doorOpen`、`trunkOpen`，初始均为 `false`。每个部件另有独立的动画进度，用于从当前视觉姿态插值到目标姿态。语音输入只设置目标状态；鼠标点击才切换目标状态。

```mermaid
flowchart TD
    Click[点击某部件] --> Toggle[toggle 部件]
    Speech[已解析语音命令] --> Set[set 部件 目标状态]
    Toggle --> Store[车况状态模块]
    Set --> Store
    Store --> Animation[动画目标姿态]
    Store --> UI[状态文字]
```

- 同一部件动画中收到新操作时，立即用**最新目标状态**替换旧目标，并从当前动画姿态平滑转向新目标；不排队执行过期动作。动画结束后外观和文字一致。
- 动画中页面可以显示“正在打开/正在关闭”；动画完成后显示“打开/关闭”。其他部件的状态和动画互不影响。
- 视角状态与车况状态分离；重置视角只恢复相机，刷新页面才将三个部件恢复关闭。
- 语音采集状态（待机、聆听、识别中、结果/错误）与车况状态分离；识别失败不会产生车控意图。

## 7. 部署、验证与边界

开发时使用 Vite 提供前端页面，并将语音请求转到本地 Express；交付时可由同一服务提供构建后的静态页面和转写入口，避免额外的跨域配置。正式访问须满足麦克风所需的安全上下文。后端只需一个转写入口和 DeepSeek API 密钥，不需要数据库或登录。

设计阶段不承诺具体延迟或识别准确率，因为它们受网络、麦克风和第三方服务影响；对应的实际体验应按 [测试计划](./test-plan.md) 的人工语音用例验收。DeepSeek ASR 的账户额度、可用性和目标 Chrome 中的 WAV 采集，应在语音开发前做一次短语音可行性验证。若该验证失败，先定位音频格式、权限或账户问题，再决定是否采用浏览器 `SpeechRecognition` 备选；无需现在购买其他模型。

## 8. 官方资料

- [DeepSeek 语音识别](https://api-docs.deepseek.com/zh-cn/guides/asr/)
- [Three.js Raycaster](https://threejs.org/docs/pages/Raycaster)
- [Three.js OrbitControls](https://threejs.org/docs/pages/OrbitControls)
- [Three.js 场景基础](https://threejs.org/manual/pages/creating-a-scene.html)
- [Vite 官方指南](https://vite.dev/guide/)
- [MDN：getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [MDN：SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
