const path = require('node:path'); // 載入路徑工具以組合跨平台檔案路徑
const http = require('node:http'); // 載入 HTTP 伺服器以供 Socket.IO 共用
const crypto = require('node:crypto'); // 載入安全字串比較工具以檢查老師密碼
const express = require('express'); // 載入 Express 網頁伺服器
const { Server } = require('socket.io'); // 載入 Socket.IO 即時通訊伺服器
const app = express(); // 建立 Express 應用程式
const server = http.createServer(app); // 建立供 Express 與 Socket.IO 共用的 HTTP 伺服器
const publicDirectory = path.join(__dirname, 'public'); // 設定公開網頁檔案目錄
const allowedOrigins = (process.env.ALLOW_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean); // 讀取逗號分隔的跨網域允許來源
const players = new Map(); // 在記憶體中保存目前連線玩家資料
const leaderboard = []; // 在記憶體中保存本局已完成玩家排行榜
const chatHistory = []; // 在記憶體中暫存最近聊天室訊息
const MAX_CHAT_HISTORY = 50; // 限制聊天室暫存訊息數量
const REQUIRED_CORRECT = 6; // 設定完成本局所需答對題數
const PORT = Number(process.env.PORT || 3000); // 讀取伺服器埠號並預設為 3000
const isAllowedOrigin = (origin, request) => !origin || allowedOrigins.includes(origin) || origin === `${request.connection.encrypted ? 'https' : 'http'}://${request.headers.host}`; // 允許同源、無來源標頭或明確列出的來源
const io = new Server(server, { cors: { origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)), methods: ['GET', 'POST'] }, allowRequest: (request, callback) => callback(null, isAllowedOrigin(request.headers.origin, request)) }); // 建立受允許來源限制的 Socket.IO 伺服器
app.use(express.static(publicDirectory)); // 優先提供 public 資料夾內的網頁
app.use(express.static(__dirname)); // 同時提供現有根目錄中的遊戲程式與函式庫
app.get('/health', (request, response) => response.json({ ok: true, players: players.size, completed: leaderboard.length })); // 提供伺服器健康狀態與即時人數
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value); // 確認傳入資料為一般物件
const isNumberBetween = (value, minimum, maximum) => typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum; // 檢查有限數值是否在允許範圍
const respondError = (socket, message, acknowledge) => { // 統一回覆資料驗證錯誤
  socket.emit('server-error', { message }); // 通知發送端發生錯誤
  if (typeof acknowledge === 'function') acknowledge({ ok: false, error: message }); // 若有確認回呼則回覆錯誤內容
}; // 錯誤回覆函式結束
const makeLeaderboard = () => leaderboard.map((entry, index) => ({ rank: index + 1, nickname: entry.nickname, roleId: entry.roleId, correctCount: entry.correctCount, firstTryCorrectCount: entry.firstTryCorrectCount, finishOrder: entry.finishOrder, durationMs: entry.durationMs, finishedAt: entry.finishedAt })); // 建立不暴露內部狀態的排行榜資料
const broadcastRank = () => io.emit('rank', makeLeaderboard()); // 將最新排行榜廣播給所有連線玩家
const broadcastPlayers = () => io.emit('players', Array.from(players.values(), (player) => ({ id: player.id, nickname: player.nickname, roleId: player.roleId, x: player.x, z: player.z, facing: player.facing, correctCount: player.correctCount, firstTryCorrectCount: player.firstTryCorrectCount }))); // 廣播所有玩家的位置與進度
const resetRound = () => { // 清除排行榜並重新開始本局計時
  leaderboard.length = 0; // 清空記憶體排行榜
  const startedAt = Date.now(); // 以伺服器時間記錄新局起始時間
  players.forEach((player) => { player.correctCount = 0; player.firstTryCorrectCount = 0; player.completed = false; player.joinedAt = startedAt; }); // 重設所有線上玩家進度與計時
  broadcastRank(); // 廣播清空後的排行榜
  io.emit('round-reset'); // 通知所有玩家新局已開始
  broadcastPlayers(); // 廣播重設後的玩家狀態
}; // 新局重設函式結束
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('環境變數 PORT 必須是 1 到 65535 的整數。'); // 明確拒絕無效的伺服器埠號
io.on('connection', (socket) => { // 處理新的玩家連線
  socket.emit('rank', makeLeaderboard()); // 讓新連線玩家立即取得目前排行榜
  socket.emit('chat-history', chatHistory); // 讓新連線玩家取得暫存聊天室訊息
  socket.on('join', (payload, acknowledge) => { // 處理玩家加入遊戲事件
    if (!isRecord(payload) || typeof payload.nickname !== 'string' || !Number.isInteger(payload.roleId) || payload.roleId < 0 || payload.roleId > 19) return respondError(socket, '加入資料格式錯誤，角色編號需為 0 至 19。', acknowledge); // 驗證加入欄位與角色編號
    const nickname = payload.nickname.trim(); // 移除暱稱前後空白
    const nicknameLength = Array.from(nickname).length; // 以 Unicode 字元計算暱稱長度
    if (nicknameLength < 1 || nicknameLength > 12 || /[\u0000-\u001f\u007f]/u.test(nickname)) return respondError(socket, '暱稱需為 1 至 12 個字，且不可包含控制字元。', acknowledge); // 驗證暱稱長度及內容
    const previous = players.get(socket.id); // 取得此連線先前的玩家狀態
    const now = Date.now(); // 以伺服器時間記錄加入時間
    players.set(socket.id, { id: socket.id, nickname, roleId: payload.roleId, x: previous ? previous.x : 0, z: previous ? previous.z : 0, facing: previous ? previous.facing : 0, correctCount: previous ? previous.correctCount : 0, firstTryCorrectCount: previous ? previous.firstTryCorrectCount : 0, completed: previous ? previous.completed : false, joinedAt: previous ? previous.joinedAt : now, lastChatAt: previous ? previous.lastChatAt : 0 }); // 保存驗證後的玩家狀態
    if (typeof acknowledge === 'function') acknowledge({ ok: true, id: socket.id }); // 回覆加入成功與伺服器玩家識別碼
    broadcastPlayers(); // 立即廣播加入後的玩家清單
  }); // join 事件處理結束
  socket.on('move', (payload, acknowledge) => { // 處理玩家位置更新事件
    const player = players.get(socket.id); // 取得已加入的玩家狀態
    if (!player) return respondError(socket, '請先加入遊戲再更新位置。', acknowledge); // 拒絕未加入玩家的位置更新
    if (!isRecord(payload) || !isNumberBetween(payload.x, -100, 100) || !isNumberBetween(payload.z, -100, 100) || !isNumberBetween(payload.facing, -Math.PI * 2, Math.PI * 2)) return respondError(socket, '位置或面向超出允許範圍。', acknowledge); // 驗證座標與面向角度
    player.x = payload.x; // 更新玩家 X 座標
    player.z = payload.z; // 更新玩家 Z 座標
    player.facing = payload.facing; // 更新玩家面向角度
    if (typeof acknowledge === 'function') acknowledge({ ok: true }); // 回覆位置更新成功
  }); // move 事件處理結束
  socket.on('progress', (payload, acknowledge) => { // 處理玩家答題進度更新事件
    const player = players.get(socket.id); // 取得已加入的玩家狀態
    if (!player) return respondError(socket, '請先加入遊戲再更新答題進度。', acknowledge); // 拒絕未加入玩家的進度更新
    if (!isRecord(payload) || !Number.isInteger(payload.correctCount) || !Number.isInteger(payload.firstTryCorrectCount) || payload.correctCount < 0 || payload.correctCount > REQUIRED_CORRECT || payload.firstTryCorrectCount < 0 || payload.firstTryCorrectCount > payload.correctCount) return respondError(socket, '答題進度需介於 0 至 6，且第一次答對數不可大於答對總數。', acknowledge); // 驗證答對題數範圍與相互關係
    if (payload.correctCount < player.correctCount || payload.firstTryCorrectCount < player.firstTryCorrectCount) return respondError(socket, '答題進度不可倒退。', acknowledge); // 拒絕倒退的進度更新
    player.correctCount = payload.correctCount; // 儲存答對題數
    player.firstTryCorrectCount = payload.firstTryCorrectCount; // 儲存第一次答對題數
    if (player.correctCount === REQUIRED_CORRECT && !player.completed) { // 首次答對六題時登記完成順序與用時
      const finishedAt = Date.now(); // 使用伺服器時間記錄完賽時間
      player.completed = true; // 標記玩家已完成本局
      leaderboard.push({ nickname: player.nickname, roleId: player.roleId, correctCount: player.correctCount, firstTryCorrectCount: player.firstTryCorrectCount, finishOrder: leaderboard.length + 1, durationMs: Math.max(0, finishedAt - player.joinedAt), finishedAt }); // 依伺服器時間順序加入排行榜
      leaderboard.sort((first, second) => first.finishedAt - second.finishedAt); // 依伺服器記錄的完成時間排序
      broadcastRank(); // 排行榜變動時廣播最新結果
    } // 六題完成判斷結束
    if (typeof acknowledge === 'function') acknowledge({ ok: true, completed: player.completed }); // 回覆進度更新結果
  }); // progress 事件處理結束
  socket.on('chat-message', (payload, acknowledge) => { // 處理玩家聊天室訊息
    const player = players.get(socket.id); // 取得已加入的玩家狀態
    if (!player) return respondError(socket, '請先加入遊戲再傳送聊天室訊息。', acknowledge); // 拒絕未加入玩家傳送訊息
    if (!isRecord(payload) || typeof payload.message !== 'string') return respondError(socket, '聊天室訊息格式錯誤。', acknowledge); // 驗證聊天室訊息格式
    const message = payload.message.trim(); // 移除訊息前後空白
    if (Array.from(message).length < 1 || Array.from(message).length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(message)) return respondError(socket, '訊息需為 1 至 500 個字，且不可包含控制字元。', acknowledge); // 限制訊息長度並拒絕控制字元
    const now = Date.now(); // 以伺服器時間執行訊息傳送頻率限制
    if (now - player.lastChatAt < 300) return respondError(socket, '傳送太頻繁，請稍後再試。', acknowledge); // 限制單一玩家每 300 毫秒最多傳送一則
    player.lastChatAt = now; // 更新玩家最近傳送時間
    const chatMessage = { nickname: player.nickname, message, sentAt: now }; // 建立包含伺服器時間的聊天室訊息
    chatHistory.push(chatMessage); // 將訊息暫存於記憶體
    if (chatHistory.length > MAX_CHAT_HISTORY) chatHistory.shift(); // 超過上限時移除最舊訊息
    io.emit('chat-message', chatMessage); // 將訊息廣播給所有玩家
    if (typeof acknowledge === 'function') acknowledge({ ok: true }); // 回覆訊息傳送成功
  }); // chat-message 事件處理結束
  socket.on('reset', (payload, acknowledge) => { // 處理老師重設新局事件
    const teacherKey = process.env.TEACHER_KEY || ''; // 讀取伺服器端老師密碼
    const suppliedKey = isRecord(payload) && typeof payload.password === 'string' ? payload.password : ''; // 安全取得使用者提交的密碼
    const expectedBuffer = Buffer.from(teacherKey); // 將正確密碼轉成位元組
    const suppliedBuffer = Buffer.from(suppliedKey); // 將輸入密碼轉成位元組
    const passwordMatches = expectedBuffer.length > 0 && expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer); // 以固定時間比較密碼並禁止空白伺服器密碼
    if (!passwordMatches) return respondError(socket, '老師密碼錯誤或伺服器尚未設定 TEACHER_KEY。', acknowledge); // 拒絕錯誤或未設定的老師密碼
    resetRound(); // 清空排行榜與所有線上玩家本局進度
    if (typeof acknowledge === 'function') acknowledge({ ok: true }); // 回覆重設成功
  }); // reset 事件處理結束
  socket.on('disconnect', () => { // 處理玩家中斷連線
    players.delete(socket.id); // 從記憶體移除離線玩家
    broadcastPlayers(); // 立即廣播玩家離線後的清單
  }); // disconnect 事件處理結束
}); // 新連線處理結束
setInterval(broadcastPlayers, 100); // 每 0.1 秒廣播所有連線玩家的位置與進度
server.listen(PORT, () => console.log(`多人遊戲伺服器已啟動：http://localhost:${PORT}`)); // 啟動伺服器並顯示本機網址
