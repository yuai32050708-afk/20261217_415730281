let scene3D; // 儲存 PlatformScene3D 場景實例
let setupPanelEl; // 角色設定面板 DOM
let quizModalEl; // 四選一數學考題視窗 DOM
let rightHudEl; // 右上角「玩家角色設定與即時資訊」DOM
let chatBoxEl; // 左下角「全班多人聊天室」DOM
let chatMessagesEl; // 聊天訊息列表容器
let chatInputEl; // 聊天輸入框
let chatOnlineEl; // 線上人數顯示元素

let socket = null; // Socket.IO 連線實例
window.mySocketId = null; // 儲存自己的 Socket ID
let onlinePlayersCount = 1; // 線上人數（含自己）

let gameStarted = false; // 遊戲是否已開始
let wrongCrossTimer = 0; // 答錯打叉剩餘秒數
let allCompletedBannerVisible = false; // 5 題全對完成橫幅狀態
const pressedKeys = {}; // 按鍵狀態表
const failedQuestionIds = new Set(); // 曾答錯的題目 ID 集合
let firstTryCorrectCount = 0; // 第一次答對題數
let lastMoveEmitTime = 0; // 上次同步移動座標的時間戳

let currentPlayerConfig = { // 目前玩家設定快取
  nickname: '小島探險家', // 暱稱
  hairLength: 'medium', // 髮長
  hasHat: true, // 是否戴帽
  hatColor: 0xffbe0b, // 帽色
  shirtColor: 0xff6b6b, // 衣色
  pantsColor: 0x3b2f2f, // 褲色
  hasPet: true, // 是否攜帶寵物
  petType: 'dog', // 寵物類型
  petSide: 'right' // 寵物位置
}; // 預設設定結束

const colorOptions = [ // 顏色選項清單
  { label: '奶白', hex: 0xf4f7fb, css: '#F4F7FB' }, // 奶白
  { label: '海軍藍', hex: 0x3b5998, css: '#3B5998' }, // 海軍藍
  { label: '珊瑚紅', hex: 0xff6b6b, css: '#FF6B6B' }, // 珊瑚紅
  { label: '明亮黃', hex: 0xffbe0b, css: '#FFBE0B' }, // 明亮黃
  { label: '薄荷青', hex: 0x4ecdc4, css: '#4ECDC4' }, // 薄荷青
  { label: '葡萄紫', hex: 0x8338ec, css: '#8338EC' }, // 葡萄紫
  { label: '深棕灰', hex: 0x3b2f2f, css: '#3B2F2F' }, // 深棕灰
  { label: '草木綠', hex: 0x52b788, css: '#52B788' } // 草木綠
]; // 顏色選項結束

function hexToCssColor(hexNum) { // 將 16 進位色碼轉為 #RRGGBB 字串
  return '#' + Number(hexNum || 0).toString(16).padStart(6, '0').toUpperCase(); // 回傳大寫色碼
} // hexToCssColor 結束

function getAccessoriesText(cfg) { // 依設定組成穿戴配件文字
  const items = []; // 配件清單
  if (cfg.hasHat) items.push('遮陽帽'); // 帽子
  if (cfg.hasPet) { // 寵物
    const petNameMap = { dog: '小狗寵物', cat: '小貓寵物', rabbit: '小兔寵物' }; // 寵物名稱對應
    items.push(petNameMap[cfg.petType] || '小寵物'); // 加入寵物
  } // 寵物判斷結束
  return items.length > 0 ? items.join('、') : '無穿戴配件'; // 回傳文字
} // getAccessoriesText 結束

function setup() { // p5.js 初始化
  const cnv = createCanvas(windowWidth, windowHeight); // 全視窗 p5 畫布
  cnv.position(0, 0); // 左上角定位
  cnv.style('pointer-events', 'none'); // 不阻擋滑鼠操作
  cnv.style('z-index', '1'); // 置於 3D 畫布上方

  scene3D = new PlatformScene3D(document.body); // 建立 3D 場景
  scene3D.onOpenStampQuestion = (station) => { // 綁定集章點觸發考題
    openQuizModal(station); // 開啟數學考題
  }; // 回呼設定結束

  const initialY = typeof mouseY === 'number' && mouseY > 0 ? mouseY : height * 0.5; // 初始游標 Y
  scene3D.setFovFromMouseY(initialY, height); // 設定初始 FOV

  createStartSetupPanel(); // 建立開局角色設定面板
  createQuizModal(); // 建立數學選擇題彈窗
  createRightInspectorHud(); // 建立右上角玩家角色設定與即時資訊面板
  createChatRoomHud(); // 建立左下角全班多人聊天室面板
  initSocketConnection(); // 初始化 Socket.IO 即時連線
  bindWindowMouseControls(); // 綁定滑鼠、滾輪與鍵盤事件
} // setup 結束

function initSocketConnection() { // 初始化 Socket.IO 連線並綁定事件
  if (typeof io !== 'function') return; // 若未載入 io 則略過
  socket = io(); // 連線至伺服器

  socket.on('connect', () => { // 連線成功
    window.mySocketId = socket.id; // 記錄自己的 Socket ID
    if (gameStarted) emitPlayerJoin(); // 若已開始遊戲則重新加入同步
  }); // 連線事件結束

  socket.on('players', (list) => { // 接收伺服器廣播的線上玩家清單
    if (Array.isArray(list)) { // 確認為陣列
      onlinePlayersCount = Math.max(1, list.length); // 更新線上人數
      if (chatOnlineEl) chatOnlineEl.textContent = `● 線上 ${onlinePlayersCount} 人`; // 更新聊天室人數
      if (scene3D) scene3D.syncRemotePlayers(list); // 同步其他玩家 3D 模型
    } // 陣列判斷結束
  }); // players 事件結束

  socket.on('chat-history', (history) => { // 接收歷史聊天訊息
    if (!Array.isArray(history) || !chatMessagesEl) return; // 確認有效
    chatMessagesEl.innerHTML = ''; // 清空舊訊息
    history.forEach((msg) => appendChatMessageItem(msg)); // 逐一渲染
  }); // chat-history 事件結束

  socket.on('chat-message', (msg) => { // 接收新聊天訊息
    appendChatMessageItem(msg); // 加入聊天室列表
  }); // chat-message 事件結束

  socket.on('round-reset', () => { // 接收老師重設新局通知
    if (!scene3D) return; // 確認場景存在
    scene3D.stampStations.forEach((st) => { // 重設所有集章點為空心橘圈
      st.completed = false; // 未完成
      st.ringMesh.geometry = st.hollowGeo; // 切回空心
      st.ringMesh.material = st.hollowMat; // 空心材質
    }); // 迴圈結束
    failedQuestionIds.clear(); // 清空答錯記錄
    firstTryCorrectCount = 0; // 重設第一次答對數
    allCompletedBannerVisible = false; // 隱藏全對橫幅
  }); // round-reset 事件結束
} // initSocketConnection 結束

function emitPlayerJoin() { // 向伺服器送出玩家加入資料
  if (!socket || !socket.connected || !scene3D || !scene3D.player) return; // 確認已連線與建立玩家
  const roleId = Math.abs(currentPlayerConfig.shirtColor + currentPlayerConfig.pantsColor) % 20; // 對應 0～19 角色編號
  socket.emit('join', { // 發送 join 事件
    nickname: currentPlayerConfig.nickname, // 暱稱
    roleId // 角色編號 0..19
  }); // 發送結束
} // emitPlayerJoin 結束

function emitPlayerMoveIfNeeded() { // 節流同步玩家座標至伺服器
  if (!socket || !socket.connected || !gameStarted || !scene3D || !scene3D.player) return; // 未連線或未開始略過
  const now = performance.now(); // 目前時間
  if (now - lastMoveEmitTime < 100) return; // 每 0.1 秒同步一次
  lastMoveEmitTime = now; // 更新時間

  const pos = scene3D.player.group.position; // 玩家座標
  const facing = scene3D.player.group.rotation.y; // 玩家面向
  socket.emit('move', { x: pos.x, z: pos.z, facing }); // 發送位置
} // emitPlayerMoveIfNeeded 結束

window.reportGameProgress = function (completedCount, firstTryCount) { // 同步答題進度至伺服器
  if (!socket || !socket.connected) return; // 未連線略過
  socket.emit('progress', { // 發送進度
    correctCount: completedCount, // 答對題數
    firstTryCorrectCount: firstTryCount // 第一次答對題數
  }); // 發送結束
}; // reportGameProgress 結束

function appendChatMessageItem(msg) { // 在聊天室新增一則訊息列
  if (!chatMessagesEl || !msg) return; // 確認容器與訊息存在
  const item = document.createElement('div'); // 訊息元素
  item.style.marginBottom = '4px'; // 下方間距
  item.style.lineHeight = '1.35'; // 行高
  item.style.wordBreak = 'break-word'; // 自動換行
  item.innerHTML = `<span style="color:#0284c7;font-weight:bold;">${escapeHtml(msg.nickname || '同學')}</span>：<span style="color:#1e293b;">${escapeHtml(msg.message || '')}</span>`; // 安全填入內容
  chatMessagesEl.appendChild(item); // 加入列表
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight; // 自動捲動至最新訊息
} // appendChatMessageItem 結束

function escapeHtml(str) { // 跳脫 HTML 特殊字元避免 XSS
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
} // escapeHtml 結束

function sendChatMessage() { // 送出聊天室訊息
  if (!chatInputEl) return; // 確認輸入框存在
  const text = chatInputEl.value.trim(); // 取得文字
  if (!text) return; // 空訊息不送出

  if (socket && socket.connected && gameStarted) { // 已連線且已加入遊戲時送出伺服器
    socket.emit('chat-message', { message: text }, (res) => { // 發送聊天訊息
      if (res && res.ok === false) { // 若伺服器回覆錯誤則本機提示
        appendChatMessageItem({ nickname: '系統', message: res.error }); // 顯示錯誤訊息
      } // 判斷結束
    }); // 發送結束
  } else { // 尚未加入伺服器時本機顯示提示
    appendChatMessageItem({ nickname: currentPlayerConfig.nickname, message: text }); // 本機顯示
  } // 分支結束

  chatInputEl.value = ''; // 清空輸入框
} // sendChatMessage 結束

function createStartSetupPanel() { // 建立角色設定面板
  setupPanelEl = document.createElement('div'); // 建立面板
  setupPanelEl.style.position = 'fixed'; // 固定位置
  setupPanelEl.style.top = '50%'; // 垂直置中
  setupPanelEl.style.left = '50%'; // 水平置中
  setupPanelEl.style.transform = 'translate(-50%, -50%)'; // 精準置中
  setupPanelEl.style.zIndex = '30'; // 最上層
  setupPanelEl.style.background = 'rgba(255, 255, 255, 0.96)'; // 白底
  setupPanelEl.style.padding = '20px 24px'; // 內距
  setupPanelEl.style.borderRadius = '14px'; // 圓角
  setupPanelEl.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.2)'; // 陰影
  setupPanelEl.style.fontFamily = 'sans-serif'; // 字體
  setupPanelEl.style.minWidth = '310px'; // 最小寬度

  const buildColorSelect = (id, defaultHex) => { // 顏色下拉選單輔助函式
    const sel = document.createElement('select'); // select 元素
    sel.id = id; // ID
    sel.style.marginLeft = '8px'; // 間距
    colorOptions.forEach((opt) => { // 加入選項
      const option = document.createElement('option'); // option 元素
      option.value = String(opt.hex); // 色碼
      option.textContent = opt.label; // 名稱
      if (opt.hex === defaultHex) option.selected = true; // 預設選中
      sel.appendChild(option); // 加入
    }); // 迴圈結束
    return sel; // 回傳選單
  }; // buildColorSelect 結束

  setupPanelEl.innerHTML = `
    <h3 style="margin:0 0 12px 0;color:#1e293b;">玩家角色設定</h3>
    <div style="margin-bottom:10px;">
      <label for="playerNicknameInput">角色暱稱：</label>
      <input id="playerNicknameInput" type="text" value="${escapeHtml(currentPlayerConfig.nickname)}" maxlength="12" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;" />
    </div>
    <div style="margin-bottom:10px;">
      <label for="hairLengthSelect">髮型長短：</label>
      <select id="hairLengthSelect" style="margin-left:8px;">
        <option value="short">短髮</option>
        <option value="medium" selected>中長髮</option>
        <option value="long">長髮</option>
      </select>
    </div>
    <div style="margin-bottom:10px;">
      <label><input id="hasHatCheckbox" type="checkbox" ${currentPlayerConfig.hasHat ? 'checked' : ''} /> 戴遮陽帽</label>
      <span id="hatColorSlot"></span>
    </div>
    <div style="margin-bottom:10px;">
      <label>上衣顏色：</label>
      <span id="shirtColorSlot"></span>
    </div>
    <div style="margin-bottom:10px;">
      <label>褲裝顏色：</label>
      <span id="pantsColorSlot"></span>
    </div>
    <div style="margin-bottom:14px;">
      <label><input id="hasPetCheckbox" type="checkbox" ${currentPlayerConfig.hasPet ? 'checked' : ''} /> 攜帶小寵物</label>
      <select id="petTypeSelect" style="margin-left:8px;">
        <option value="dog" selected>可愛小狗</option>
        <option value="cat">Q版小貓</option>
        <option value="rabbit">米白小兔</option>
      </select>
      <select id="petSideSelect" style="margin-left:6px;">
        <option value="left">左側</option>
        <option value="right" selected>右側</option>
      </select>
    </div>
    <button id="startGameBtn" type="button" style="width:100%;padding:9px;background:#2563eb;color:#fff;border:none;border-radius:8px;font-size:15px;cursor:pointer;">開始探險</button>
  `; // HTML 結束

  document.body.appendChild(setupPanelEl); // 加入網頁

  setupPanelEl.querySelector('#hatColorSlot').appendChild(buildColorSelect('hatColorSelect', currentPlayerConfig.hatColor)); // 帽色選單
  setupPanelEl.querySelector('#shirtColorSlot').appendChild(buildColorSelect('shirtColorSelect', currentPlayerConfig.shirtColor)); // 衣色選單
  setupPanelEl.querySelector('#pantsColorSlot').appendChild(buildColorSelect('pantsColorSelect', currentPlayerConfig.pantsColor)); // 褲色選單

  setupPanelEl.querySelector('#startGameBtn').addEventListener('click', () => { // 開始按鈕事件
    currentPlayerConfig = { // 更新設定快取
      nickname: setupPanelEl.querySelector('#playerNicknameInput').value, // 暱稱
      hairLength: setupPanelEl.querySelector('#hairLengthSelect').value, // 髮長
      hasHat: setupPanelEl.querySelector('#hasHatCheckbox').checked, // 是否有帽
      hatColor: Number(setupPanelEl.querySelector('#hatColorSelect').value), // 帽色
      shirtColor: Number(setupPanelEl.querySelector('#shirtColorSelect').value), // 衣色
      pantsColor: Number(setupPanelEl.querySelector('#pantsColorSelect').value), // 褲色
      hasPet: setupPanelEl.querySelector('#hasPetCheckbox').checked, // 是否有寵物
      petType: setupPanelEl.querySelector('#petTypeSelect').value, // 寵物類型
      petSide: setupPanelEl.querySelector('#petSideSelect').value // 寵物側邊
    }; // 設定更新結束

    scene3D.startPlayerGame(currentPlayerConfig); // 建立 3D 玩家與寵物
    emitPlayerJoin(); // 通知伺服器加入

    allCompletedBannerVisible = false; // 重設全對橫幅
    wrongCrossTimer = 0; // 重設打叉計時
    failedQuestionIds.clear(); // 清空答錯記錄
    firstTryCorrectCount = 0; // 重設第一次答對數
    gameStarted = true; // 開始遊戲
    setupPanelEl.style.display = 'none'; // 隱藏設定面板
    updateRightInspectorHud(); // 立即刷新右上角資訊面板
  }); // 按鈕事件結束
} // createStartSetupPanel 結束

function createRightInspectorHud() { // 建立右上角「玩家角色設定與即時資訊」面板
  rightHudEl = document.createElement('div'); // 建立面板
  rightHudEl.style.position = 'fixed'; // 固定位置
  rightHudEl.style.top = '16px'; // 頂部間距
  rightHudEl.style.right = '16px'; // 右側間距
  rightHudEl.style.zIndex = '15'; // 層級
  rightHudEl.style.width = '248px'; // 寬度
  rightHudEl.style.background = 'rgba(255, 255, 255, 0.92)'; // 半透明白底
  rightHudEl.style.border = '1px solid #cbd5e1'; // 邊框
  rightHudEl.style.borderRadius = '12px'; // 圓角
  rightHudEl.style.padding = '12px 14px'; // 內距
  rightHudEl.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.12)'; // 陰影
  rightHudEl.style.fontFamily = 'sans-serif'; // 字體
  rightHudEl.style.fontSize = '12.5px'; // 字級
  rightHudEl.style.color = '#1e293b'; // 文字顏色

  document.body.appendChild(rightHudEl); // 加入網頁
  updateRightInspectorHud(); // 初始化內容
} // createRightInspectorHud 結束

function updateRightInspectorHud() { // 更新右上角玩家角色設定與即時資訊內容
  if (!rightHudEl) return; // 確認面板存在

  const shirtCss = hexToCssColor(currentPlayerConfig.shirtColor); // 上衣色碼
  const pantsCss = hexToCssColor(currentPlayerConfig.pantsColor); // 褲裝色碼
  const accText = getAccessoriesText(currentPlayerConfig); // 穿戴配件文字

  const pos = (scene3D && scene3D.player && scene3D.player.group)
    ? scene3D.player.group.position
    : { x: 0, z: 2.3 }; // 即時座標

  const locText = scene3D ? scene3D.getCurrentLocationLabel() : '中央主島'; // 目前位置
  const statusText = scene3D ? scene3D.getPlayerStatusText() : '尚未開始'; // 行動狀態
  const fovDeg = scene3D ? Math.round(scene3D.targetFov) : 45; // 攝影機視角
  const zoomRatio = scene3D ? (40 / Math.max(1, scene3D.viewSize)).toFixed(2) : '1.00'; // 縮放倍率

  rightHudEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">
      <strong style="font-size:13.5px;color:#0f172a;">玩家角色設定與即時資訊</strong>
      <button id="reopenSetupBtn" type="button" style="padding:3px 8px;font-size:11.5px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:6px;cursor:pointer;">重新設定角色</button>
    </div>
    <div style="line-height:1.65;">
      <div>角色暱稱：<strong>${escapeHtml(scene3D ? scene3D.playerNickname : currentPlayerConfig.nickname)}</strong></div>
      <div>上衣顏色：<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${shirtCss};border:1px solid #94a3b8;vertical-align:middle;"></span> ${shirtCss}</div>
      <div>褲裝顏色：<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${pantsCss};border:1px solid #94a3b8;vertical-align:middle;"></span> ${pantsCss}</div>
      <div>穿戴配件：${escapeHtml(accText)}</div>
      <hr style="border:none;border-top:1px dashed #cbd5e1;margin:6px 0;" />
      <div>目前位置：<strong>${escapeHtml(locText)}</strong></div>
      <div>即時座標：X: ${pos.x.toFixed(1)}, Z: ${pos.z.toFixed(1)}</div>
      <div>行動狀態：${escapeHtml(statusText)}</div>
      <div style="color:#475569;font-size:11.5px;margin-top:2px;">攝影機視角：${fovDeg}° ｜ 縮放倍率：${zoomRatio}x</div>
    </div>
  `; // 內容結束

  const btn = rightHudEl.querySelector('#reopenSetupBtn'); // 重新設定按鈕
  if (btn) { // 綁定點擊事件
    btn.addEventListener('click', () => { // 重新開啟角色設定面板
      if (setupPanelEl) setupPanelEl.style.display = 'block'; // 顯示設定面板
    }); // 點擊事件結束
  } // 判斷結束
} // updateRightInspectorHud 結束

function createChatRoomHud() { // 建立左下角「全班多人聊天室」面板
  chatBoxEl = document.createElement('div'); // 建立聊天室容器
  chatBoxEl.style.position = 'fixed'; // 固定位置
  chatBoxEl.style.bottom = '16px'; // 底部間距
  chatBoxEl.style.left = '16px'; // 左側間距
  chatBoxEl.style.zIndex = '15'; // 層級
  chatBoxEl.style.width = '286px'; // 寬度
  chatBoxEl.style.background = 'rgba(255, 255, 255, 0.94)'; // 白底
  chatBoxEl.style.border = '1px solid #cbd5e1'; // 邊框
  chatBoxEl.style.borderRadius = '12px'; // 圓角
  chatBoxEl.style.padding = '10px 12px'; // 內距
  chatBoxEl.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.12)'; // 陰影
  chatBoxEl.style.fontFamily = 'sans-serif'; // 字體
  chatBoxEl.style.fontSize = '12px'; // 字級

  chatBoxEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">
      <strong style="color:#0f172a;font-size:13px;">全班多人聊天室</strong>
      <span id="chatOnlineCount" style="color:#16a34a;font-weight:bold;font-size:11.5px;">● 線上 ${onlinePlayersCount} 人</span>
    </div>
    <div id="chatMessagesList" style="height:108px;overflow-y:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin-bottom:7px;"></div>
    <div style="display:flex;gap:6px;">
      <input id="chatMessageInput" type="text" placeholder="輸入聊天訊息 Enter 發送..." maxlength="200" style="flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
      <button id="sendChatBtn" type="button" style="padding:5px 10px;background:#2563eb;color:#fff;border:none;border-radius:6px;font-size:12px;cursor:pointer;">送出</button>
    </div>
  `; // HTML 結束

  document.body.appendChild(chatBoxEl); // 加入網頁

  chatMessagesEl = chatBoxEl.querySelector('#chatMessagesList'); // 訊息列表
  chatInputEl = chatBoxEl.querySelector('#chatMessageInput'); // 輸入框
  chatOnlineEl = chatBoxEl.querySelector('#chatOnlineCount'); // 線上人數

  const sendBtn = chatBoxEl.querySelector('#sendChatBtn'); // 送出按鈕
  sendBtn.addEventListener('click', sendChatMessage); // 點擊送出

  chatInputEl.addEventListener('keydown', (e) => { // 輸入框按鍵監聽
    e.stopPropagation(); // 避免觸發方向鍵移動
    if (e.key === 'Enter') { // 按下 Enter 送出
      e.preventDefault(); // 阻止預設送出
      sendChatMessage(); // 送出訊息
    } // Enter 判斷結束
  }); // keydown 結束
} // createChatRoomHud 結束

function createQuizModal() { // 建立四選一數學選擇題視窗
  quizModalEl = document.createElement('div'); // 建立彈窗
  quizModalEl.style.position = 'fixed'; // 固定位置
  quizModalEl.style.top = '50%'; // 垂直置中
  quizModalEl.style.left = '50%'; // 水平置中
  quizModalEl.style.transform = 'translate(-50%, -50%)'; // 精準置中
  quizModalEl.style.zIndex = '25'; // 層級
  quizModalEl.style.background = 'rgba(255, 255, 255, 0.97)'; // 白底
  quizModalEl.style.padding = '22px 26px'; // 內距
  quizModalEl.style.borderRadius = '14px'; // 圓角
  quizModalEl.style.boxShadow = '0 12px 32px rgba(0, 0, 0, 0.22)'; // 陰影
  quizModalEl.style.fontFamily = 'sans-serif'; // 字體
  quizModalEl.style.minWidth = '320px'; // 最小寬度
  quizModalEl.style.display = 'none'; // 初始隱藏

  document.body.appendChild(quizModalEl); // 加入網頁
} // createQuizModal 結束

function openQuizModal(station) { // 顯示四選一數學選擇題
  if (!quizModalEl || !station) return; // 確認存在

  const optionButtonsHtml = station.options.map((optText, idx) => ( // 四個選項按鈕
    `<button type="button" data-opt-idx="${idx}" style="display:block;width:100%;text-align:left;margin:7px 0;padding:10px 14px;border:1.5px solid #cbd5e1;background:#f8fafc;color:#0f172a;border-radius:8px;font-size:15px;cursor:pointer;">
      ${['A', 'B', 'C', 'D'][idx]}. ${optText}
    </button>`
  )).join(''); // 選項組裝完成

  quizModalEl.innerHTML = `
    <div style="font-size:13px;font-weight:bold;color:#ff7b00;margin-bottom:4px;">${station.platformName}・${station.title}</div>
    <h3 style="margin:0 0 14px 0;color:#1e293b;font-size:18px;">${station.question}</h3>
    <div id="quizOptionsBox">${optionButtonsHtml}</div>
    <button id="closeQuizBtn" type="button" style="margin-top:10px;padding:6px 12px;background:#e2e8f0;color:#334155;border:none;border-radius:6px;cursor:pointer;font-size:13px;">稍後再答</button>
  `; // 內容結束

  quizModalEl.style.display = 'block'; // 顯示視窗

  const optionBtns = quizModalEl.querySelectorAll('#quizOptionsBox button'); // 選項按鈕
  optionBtns.forEach((btn) => { // 逐一綁定
    btn.addEventListener('click', () => { // 點擊作答
      const chosenIdx = Number(btn.getAttribute('data-opt-idx')); // 選擇索引
      if (chosenIdx === station.correctIndex) { // 答對
        scene3D.markStampCompleted(station.id); // 標記完成並轉實心橘圈
        quizModalEl.style.display = 'none'; // 關閉視窗
        const completedCount = scene3D.stampStations.filter((s) => s.completed).length; // 已完成數
        if (!failedQuestionIds.has(station.id)) firstTryCorrectCount += 1; // 第一次答對數
        if (typeof window.reportGameProgress === 'function') window.reportGameProgress(completedCount, firstTryCorrectCount); // 同步伺服器
        if (completedCount >= scene3D.stampStations.length) { // 5 題全對
          allCompletedBannerVisible = true; // 顯示完成橫幅
        } // 判斷結束
      } else { // 答錯
        failedQuestionIds.add(station.id); // 記錄答錯
        wrongCrossTimer = 1.3; // 顯示打叉 1.3 秒
        btn.style.borderColor = '#ef4444'; // 紅框
        btn.style.background = '#fef2f2'; // 淺紅底
      } // 分支結束
    }); // 點擊監聽結束
  }); // 迴圈結束

  quizModalEl.querySelector('#closeQuizBtn').addEventListener('click', () => { // 稍後再答
    quizModalEl.style.display = 'none'; // 隱藏
    scene3D.closeStampQuestionModal(); // 清除狀態
  }); // 關閉監聽結束
} // openQuizModal 結束

function updateArrowMovementFromKeys() { // 依方向鍵更新移動向量
  if (!scene3D || !gameStarted) return; // 未開始不更新
  let moveX = 0; // 左右
  let moveZ = 0; // 前後

  if (pressedKeys['ArrowLeft']) moveX -= 1; // 左
  if (pressedKeys['ArrowRight']) moveX += 1; // 右
  if (pressedKeys['ArrowUp']) moveZ += 1; // 上
  if (pressedKeys['ArrowDown']) moveZ -= 1; // 下

  scene3D.setArrowMoveInput(moveX, moveZ); // 傳遞輸入
} // updateArrowMovementFromKeys 結束

function isUiOverlayTarget(target) { // 判斷點擊是否落在任何 DOM UI 面板上
  const panels = [setupPanelEl, quizModalEl, rightHudEl, chatBoxEl]; // UI 清單
  return panels.some((el) => el && el.style.display !== 'none' && el.contains(target)); // 回傳是否命中
} // isUiOverlayTarget 結束

function bindWindowMouseControls() { // 綁定滑鼠、滾輪與方向鍵事件
  window.addEventListener('pointermove', (e) => { // 游標移動
    if (scene3D) { // 場景存在
      scene3D.setFovFromMouseY(e.clientY, windowHeight); // 調整 FOV
      if (e.buttons & 1) { // 左鍵按住
        scene3D.dragCamera(e.clientX, e.clientY); // 旋轉攝影機
      } // 判斷結束
    } // 判斷結束
  }); // pointermove 結束

  window.addEventListener('pointerdown', (e) => { // 滑鼠按下
    if (isUiOverlayTarget(e.target)) return; // 命中 UI 不操作場景
    if (e.button === 0 && scene3D) { // 左鍵
      scene3D.beginLeftDrag(e.clientX, e.clientY); // 開始拖曳或點擊
    } // 判斷結束
  }); // pointerdown 結束

  window.addEventListener('pointerup', (e) => { // 滑鼠放開
    if (isUiOverlayTarget(e.target)) return; // 命中 UI 不操作場景
    if (e.button === 0 && scene3D) { // 左鍵
      scene3D.endLeftDrag(e.clientX, e.clientY); // 結束拖曳或移動角色
    } // 判斷結束
  }); // pointerup 結束

  window.addEventListener('wheel', (e) => { // 滾輪縮放
    if (isUiOverlayTarget(e.target)) return; // 捲動聊天室時不縮放地圖
    if (scene3D) { // 場景存在
      scene3D.adjustViewSizeByWheel(e.deltaY); // 縮放
    } // 判斷結束
    e.preventDefault(); // 阻止預設捲動
  }, { passive: false }); // passive false 結束

  window.addEventListener('keydown', (e) => { // 鍵盤按下
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return; // 輸入欄位中不移動角色
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { // 方向鍵
      if (gameStarted) e.preventDefault(); // 阻止捲動
      pressedKeys[e.key] = true; // 標記按下
      updateArrowMovementFromKeys(); // 更新輸入
    } // 判斷結束
  }); // keydown 結束

  window.addEventListener('keyup', (e) => { // 鍵盤放開
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { // 方向鍵
      pressedKeys[e.key] = false; // 標記放開
      updateArrowMovementFromKeys(); // 更新輸入
    } // 判斷結束
  }); // keyup 結束
} // bindWindowMouseControls 結束

function drawStampHudTopLeft() { // 左上角繪製「小島集章挑戰進度 0/5」與 1～5 圓圈徽章
  if (!scene3D || !scene3D.stampStations) return; // 確認集章點存在

  const stations = scene3D.stampStations; // 5 個集章點
  const total = stations.length; // 5
  const doneCount = stations.filter((s) => s.completed).length; // 已完成數

  push(); // 保存狀態
  const boxX = 16; // 左側 X
  const boxY = 16; // 頂部 Y
  const boxW = 248; // 面板寬度
  const boxH = 92; // 面板高度

  fill(255, 255, 255, 240); // 白底
  stroke(203, 213, 225); // 邊框
  strokeWeight(1.2); // 線寬
  rect(boxX, boxY, boxW, boxH, 12); // 背景框

  noStroke(); // 無邊框
  fill(15, 23, 42); // 深色文字
  textAlign(LEFT, TOP); // 左上對齊
  textSize(14); // 標題字級
  textStyle(BOLD); // 粗體
  text('小島集章挑戰進度', boxX + 14, boxY + 11); // 主標題

  textAlign(RIGHT, TOP); // 右上對齊
  fill(234, 88, 12); // 橘色進度
  text(`${doneCount}/${total}`, boxX + boxW - 14, boxY + 11); // 0/5 進度

  const circleSpacing = 40; // 圓圈間距
  const startCx = boxX + 44; // 第一顆圓圈 X
  const cy = boxY + 46; // 圓圈中心 Y

  for (let i = 0; i < total; i++) { // 繪製 1～5 圓圈
    const st = stations[i]; // 集章點
    const cx = startCx + i * circleSpacing; // 中心 X
    if (st.completed) { // 已完成：實心橘圈 + 打勾
      fill(255, 123, 0); // 橘色
      noStroke(); // 無邊框
      circle(cx, cy, 24); // 實心圓
      stroke(255); // 白勾
      strokeWeight(2.4); // 線寬
      line(cx - 5, cy, cx - 1, cy + 4); // 左半勾
      line(cx - 1, cy + 4, cx + 6, cy - 5); // 右半勾
    } else { // 未完成：空心橘圈 + 編號 1～5
      noFill(); // 空心
      stroke(255, 123, 0); // 橘色邊框
      strokeWeight(2); // 線寬
      circle(cx, cy, 24); // 圓圈
      noStroke(); // 無邊框
      fill(234, 88, 12); // 橘色數字
      textAlign(CENTER, CENTER); // 置中
      textStyle(BOLD); // 粗體
      textSize(12); // 字級
      text(String(i + 1), cx, cy + 0.5); // 編號 1～5
    } // 狀態分支結束
  } // 迴圈結束

  noStroke(); // 無邊框
  fill(100, 116, 139); // 灰色提示
  textAlign(LEFT, TOP); // 左上對齊
  textStyle(NORMAL); // 一般字重
  textSize(11); // 小字
  text('走到地圖上的空心橘色圓圈即可挑戰數學題！', boxX + 14, boxY + 67); // 提示文字
  pop(); // 還原狀態
} // drawStampHudTopLeft 結束

function drawStampScreenIndicators() { // 在 5 個集章點投影位置繪製空心或實心橘色圓圈
  if (!scene3D || !scene3D.camera || !scene3D.stampStations) return; // 確認存在

  push(); // 保存狀態
  scene3D.stampStations.forEach((st) => { // 逐一投影
    const p3 = new THREE.Vector3(st.x, st.y + 0.05, st.z); // 世界座標
    p3.project(scene3D.camera); // 投影
    if (p3.z < 1) { // 在攝影機前方
      const sx = (p3.x * 0.5 + 0.5) * width; // 螢幕 X
      const sy = (-p3.y * 0.5 + 0.5) * height; // 螢幕 Y
      if (st.completed) { // 已完成：實心橘圈
        fill(255, 123, 0, 220); // 實心橘
        noStroke(); // 無邊框
        circle(sx, sy, 18); // 圓圈
      } else { // 未完成：空心橘圈
        noFill(); // 空心
        stroke(255, 123, 0, 235); // 橘色邊框
        strokeWeight(2.5); // 線寬
        circle(sx, sy, 18); // 圓圈
      } // 分支結束
    } // 判斷結束
  }); // 迴圈結束
  pop(); // 還原狀態
} // drawStampScreenIndicators 結束

function drawNameBadgeAtWorldPos(worldPos, labelText, isSelf = false) { // 在指定 3D 世界座標上方繪製深色圓角暱稱牌
  if (!scene3D || !scene3D.camera || !labelText) return; // 確認參數有效
  const proj = worldPos.clone().project(scene3D.camera); // 投影至螢幕座標
  if (proj.z >= 1) return; // 位於攝影機後方不繪製

  const sx = (proj.x * 0.5 + 0.5) * width; // 螢幕 X
  const sy = (-proj.y * 0.5 + 0.5) * height; // 螢幕 Y

  push(); // 保存狀態
  textAlign(CENTER, CENTER); // 置中
  textSize(12); // 字級
  textStyle(BOLD); // 粗體
  const padX = 12; // 左右內距
  const badgeW = Math.max(44, textWidth(labelText) + padX * 2); // 徽章寬度
  const badgeH = 22; // 徽章高度

  rectMode(CENTER); // 中心定位
  noStroke(); // 無邊框
  if (isSelf) { // 自己使用深藍灰底色
    fill(30, 41, 59, 235); // 深炭灰
  } else { // 其他玩家／NPC 使用深灰底色
    fill(51, 65, 85, 225); // 深石板灰
  } // 顏色分支結束
  rect(sx, sy, badgeW, badgeH, 10); // 圓角牌

  fill(255, 255, 255); // 白字
  text(labelText, sx, sy + 0.5); // 暱稱文字
  pop(); // 還原狀態
} // drawNameBadgeAtWorldPos 結束

function drawAllCharacterBadges() { // 繪製玩家、其他線上玩家與 NPC 頭頂暱稱牌
  if (!scene3D || !scene3D.camera) return; // 確認存在

  if (gameStarted && scene3D.player && scene3D.player.group) { // 自己
    const pHead = scene3D.player.group.position.clone().add(new THREE.Vector3(0, 1.72, 0)); // 頭頂上方
    drawNameBadgeAtWorldPos(pHead, scene3D.playerNickname, true); // 繪製自己暱稱
  } // 自己判斷結束

  scene3D.remotePlayers.forEach((remoteObj) => { // 其他連線玩家
    if (remoteObj && remoteObj.walker && remoteObj.walker.group) { // 確認存在
      const rHead = remoteObj.walker.group.position.clone().add(new THREE.Vector3(0, 1.72, 0)); // 頭頂上方
      drawNameBadgeAtWorldPos(rHead, remoteObj.nickname, false); // 繪製暱稱
    } // 判斷結束
  }); // 迴圈結束

  scene3D.animatedAgents.forEach((agent) => { // NPC 行人與單車路人
    if (agent && agent.group) { // 確認存在
      const yOffset = agent.type === 'cyclist' ? 1.88 : 1.72; // 單車較高
      const aHead = agent.group.position.clone().add(new THREE.Vector3(0, yOffset, 0)); // 頭頂上方
      drawNameBadgeAtWorldPos(aHead, agent.displayName || '玩家', false); // 繪製暱稱
    } // 判斷結束
  }); // 迴圈結束
} // drawAllCharacterBadges 結束

function drawWrongCrossFeedback() { // 答錯時在中央顯示打叉符號 ✕
  if (wrongCrossTimer <= 0) return; // 計時結束不顯示
  wrongCrossTimer = Math.max(0, wrongCrossTimer - deltaTime / Math.max(1, frameRate())); // 遞減時間

  push(); // 保存狀態
  const cx = width * 0.5; // 中心 X
  const cy = height * 0.5; // 中心 Y
  fill(255, 255, 255, 235); // 白底
  stroke(239, 68, 68); // 紅框
  strokeWeight(4); // 線寬
  circle(cx, cy, 96); // 圓牌

  stroke(239, 68, 68); // 紅叉
  strokeWeight(8); // 線寬
  strokeCap(ROUND); // 圓端
  line(cx - 22, cy - 22, cx + 22, cy + 22); // 斜線 1
  line(cx + 22, cy - 22, cx - 22, cy + 22); // 斜線 2
  pop(); // 還原狀態
} // drawWrongCrossFeedback 結束

function drawAllCompletedBanner() { // 5 題全部答對時顯示完成橫幅
  if (!allCompletedBannerVisible) return; // 未全對不顯示

  push(); // 保存狀態
  const bw = min(440, width - 40); // 寬度
  const bh = 86; // 高度
  const bx = (width - bw) * 0.5; // X
  const by = 20; // Y

  fill(255, 250, 235, 248); // 暖金白底
  stroke(255, 123, 0); // 橘框
  strokeWeight(2.5); // 線寬
  rect(bx, by, bw, bh, 14); // 橫幅框

  noStroke(); // 無邊框
  fill(180, 83, 9); // 深橘字
  textAlign(CENTER, CENTER); // 置中
  textSize(19); // 字級
  text('🎉 恭喜全部答對！5 個集章全部完成！', width * 0.5, by + 32); // 主標

  fill(71, 85, 105); // 副標色
  textSize(13); // 字級
  text('你已完成所有島嶼數學挑戰，仍可自由探索小島！', width * 0.5, by + 60); // 副標
  pop(); // 還原狀態
} // drawAllCompletedBanner 結束

function draw() { // p5.js 每一影格繪製迴圈
  clear(); // 清空 2D 畫布
  if (scene3D) { // 場景存在
    scene3D.render(); // 更新並渲染 3D 場景
    emitPlayerMoveIfNeeded(); // 同步玩家座標至伺服器

    drawStampScreenIndicators(); // 繪製 3D 集章點圓圈
    drawAllCharacterBadges(); // 繪製頭頂暱稱牌
    drawStampHudTopLeft(); // 繪製左上角 0/5 集章進度
    drawAllCompletedBanner(); // 繪製全對橫幅
    drawWrongCrossFeedback(); // 繪製答錯打叉
    updateRightInspectorHud(); // 同步右上角即時資訊
  } // 判斷結束
} // draw 結束

function mouseMoved() { // 游標移動
  if (scene3D) scene3D.setFovFromMouseY(mouseY, height); // 調整 FOV
} // mouseMoved 結束

function mousePressed() { // 滑鼠按下
  if (mouseButton === LEFT && scene3D) scene3D.beginLeftDrag(mouseX, mouseY); // 開始
} // mousePressed 結束

function mouseDragged() { // 滑鼠拖曳
  if (mouseButton === LEFT && scene3D) scene3D.dragCamera(mouseX, mouseY); // 旋轉
} // mouseDragged 結束

function mouseReleased() { // 滑鼠放開
  if (mouseButton === LEFT && scene3D) scene3D.endLeftDrag(mouseX, mouseY); // 結束
} // mouseReleased 結束

function mouseWheel(event) { // 滾輪縮放
  if (scene3D) scene3D.adjustViewSizeByWheel(event.deltaY); // 縮放
  return false; // 阻止預設捲動
} // mouseWheel 結束

function windowResized() { // 視窗大小改變
  resizeCanvas(windowWidth, windowHeight); // 調整 p5 畫布
  if (scene3D) scene3D.resize(windowWidth, windowHeight); // 調整 3D 場景
} // windowResized 結束