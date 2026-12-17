(() => { // 使用區域作用域避免新增全域變數
  const socket = io(); // 連線至目前網頁所在的多人遊戲伺服器
  const remotePlayers = new Map(); // 保存其他玩家的 3D 角色模型
  let joined = false; // 記錄本機玩家是否已加入
  let lastProgress = ''; // 保存最近送出的進度以避免重複傳送
  const panel = document.createElement('section'); // 建立多人資訊與聊天室面板
  panel.style.cssText = 'position:fixed;right:16px;top:16px;z-index:50;width:280px;max-height:80vh;overflow:auto;padding:12px;background:rgba(255,255,255,.94);border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 6px 24px #0002;font:14px sans-serif;color:#1e293b;'; // 設定面板外觀與固定位置
  panel.innerHTML = '<strong>多人連線</strong><div id="mp-status">連線中…</div><div id="mp-count">線上玩家：0</div><h4>排行榜</h4><ol id="mp-rank"></ol><h4>聊天室</h4><div id="mp-chat" style="height:150px;overflow:auto;border:1px solid #e2e8f0;padding:6px;border-radius:6px;"></div><form id="mp-chat-form" style="display:flex;gap:4px;margin-top:6px;"><input id="mp-chat-input" maxlength="500" placeholder="輸入訊息" style="min-width:0;flex:1;"><button>傳送</button></form><details style="margin-top:8px;"><summary>老師開新一局</summary><form id="mp-reset-form" style="display:flex;gap:4px;margin-top:6px;"><input id="mp-reset-key" type="password" placeholder="老師密碼"><button>重設</button></form></details>'; // 建立連線狀態、排行榜、聊天室與老師重設介面
  document.body.appendChild(panel); // 將多人面板加入遊戲畫面
  const statusElement = panel.querySelector('#mp-status'); // 取得連線狀態元素
  const chatElement = panel.querySelector('#mp-chat'); // 取得聊天室訊息容器
  const rankElement = panel.querySelector('#mp-rank'); // 取得排行榜清單
  const addChatMessage = (entry) => { // 安全新增單筆聊天室訊息
    const row = document.createElement('div'); // 建立單行訊息元素
    const time = new Date(entry.sentAt).toLocaleTimeString(); // 將伺服器時間格式化為本地時間
    row.textContent = `[${time}] ${entry.nickname}：${entry.message}`; // 使用純文字顯示訊息避免 HTML 注入
    chatElement.appendChild(row); // 將訊息加入聊天室
    while (chatElement.children.length > 50) chatElement.firstElementChild.remove(); // 限制畫面最多顯示 50 則訊息
    chatElement.scrollTop = chatElement.scrollHeight; // 自動捲動至最新訊息
  }; // 聊天室訊息函式結束
  const characterStyle = (roleId) => { // 依角色編號建立其他玩家外觀
    const style = scene3D.generateRandomCharacterStyle(); // 取得完整的遊戲角色外觀
    style.shirtColor = scene3D.colorPalette[roleId % scene3D.colorPalette.length]; // 使用角色編號決定上衣顏色
    return style; // 回傳角色外觀
  }; // 外觀函式結束
  const syncRemotePlayers = (list) => { // 更新其他玩家的 3D 模型位置
    if (!scene3D || !scene3D.scene || !Array.isArray(list)) return; // 等待場景就緒並驗證伺服器資料
    const activeIds = new Set(list.map((player) => player.id)); // 建立目前在線玩家識別碼集合
    remotePlayers.forEach((remote, id) => { // 移除已離線玩家的 3D 模型
      if (!activeIds.has(id)) { scene3D.scene.remove(remote.group); remotePlayers.delete(id); } // 從場景與快取移除離線角色
    }); // 離線玩家清理結束
    list.forEach((player) => { // 更新每位在線玩家的位置
      if (!joined || player.id === socket.id) return; // 略過自己與尚未加入的本機玩家
      let remote = remotePlayers.get(player.id); // 尋找已建立的角色模型
      if (!remote) { remote = scene3D.createWalker(characterStyle(player.roleId), false); remotePlayers.set(player.id, remote); scene3D.scene.add(remote.group); } // 建立並加入新連線玩家的模型
      const surface = scene3D.isWalkableSurface(player.x, player.z, 0.2); // 依目前場景高度放置遠端玩家
      remote.group.position.set(player.x, surface.y, player.z); // 套用伺服器座標
      remote.group.rotation.y = player.facing; // 套用伺服器面向角度
    }); // 在線玩家更新結束
    const countElement = panel.querySelector('#mp-count'); // 取得線上人數元素
    countElement.textContent = `線上玩家：${list.length}`; // 顯示目前連線人數
  }; // 遠端玩家更新函式結束
  socket.on('connect', () => { statusElement.textContent = '已連線，請開始遊戲加入房間'; }); // 顯示成功連線狀態
  socket.on('disconnect', () => { joined = false; statusElement.textContent = '連線中斷，重新連線後請重新加入'; remotePlayers.forEach((remote) => scene3D && scene3D.scene.remove(remote.group)); remotePlayers.clear(); }); // 顯示中斷並清理遠端模型
  socket.on('connect_error', (error) => { statusElement.textContent = `連線失敗：${error.message}`; }); // 顯示連線錯誤
  socket.on('server-error', (error) => { statusElement.textContent = error.message; }); // 顯示伺服器資料驗證錯誤
  socket.on('players', syncRemotePlayers); // 接收每 0.1 秒的所有玩家狀態
  socket.on('rank', (rank) => { // 接收並繪製排行榜
    rankElement.replaceChildren(); // 清空舊排行榜
    rank.forEach((entry) => { // 逐一建立排行榜項目
      const item = document.createElement('li'); // 建立排名項目
      item.textContent = `${entry.nickname}｜${entry.durationMs / 1000} 秒｜首次答對 ${entry.firstTryCorrectCount} 題`; // 顯示伺服器記錄的完賽資料
      rankElement.appendChild(item); // 加入排行榜
    }); // 排名項目建立結束
  }); // 排行榜事件處理結束
  socket.on('chat-history', (history) => history.forEach(addChatMessage)); // 顯示伺服器暫存的最近聊天訊息
  socket.on('chat-message', addChatMessage); // 顯示所有玩家傳送的新訊息
  socket.on('round-reset', () => { lastProgress = ''; statusElement.textContent = '老師已開啟新一局'; }); // 顯示新局已重設並清空本機進度快取
  panel.querySelector('#mp-chat-form').addEventListener('submit', (event) => { // 處理聊天室訊息送出
    event.preventDefault(); // 避免表單重新載入頁面
    const input = panel.querySelector('#mp-chat-input'); // 取得聊天室輸入欄位
    const message = input.value.trim(); // 移除訊息前後空白
    if (!message) return; // 略過空訊息
    socket.emit('chat-message', { message }, (result) => { if (!result || !result.ok) statusElement.textContent = result ? result.error : '訊息傳送失敗'; }); // 傳送訊息並處理伺服器回覆
    input.value = ''; // 清空輸入欄位
  }); // 聊天室表單處理結束
  panel.querySelector('#mp-reset-form').addEventListener('submit', (event) => { // 處理老師重設表單
    event.preventDefault(); // 避免表單重新載入頁面
    const password = panel.querySelector('#mp-reset-key').value; // 讀取老師密碼
    socket.emit('reset', { password }, (result) => { statusElement.textContent = result && result.ok ? '已開啟新一局' : (result ? result.error : '重設失敗'); }); // 向伺服器提出重設並顯示結果
    panel.querySelector('#mp-reset-key').value = ''; // 送出後清除密碼欄位
  }); // 老師重設表單處理結束
  window.reportGameProgress = (correctCount, firstTryCorrectCount) => { // 提供遊戲程式回報答題進度的介面
    const progress = { correctCount, firstTryCorrectCount }; // 建立伺服器預期的進度資料
    const fingerprint = JSON.stringify(progress); // 建立進度比較字串
    if (joined && fingerprint !== lastProgress) { socket.emit('progress', progress); lastProgress = fingerprint; } // 只傳送有變化且已加入的進度
  }; // 遊戲進度介面結束
  window.setInterval(() => { // 定期偵測遊戲開始並同步本機狀態
    if (!scene3D || !scene3D.player || !gameStarted) return; // 等待玩家完成角色設定並開始遊戲
    if (!joined) { // 首次開始遊戲時向伺服器加入
      const nickname = scene3D.playerNickname; // 取得遊戲內設定的暱稱
      const colorSelect = document.getElementById('shirtColorSelect'); // 取得玩家選擇的上衣顏色
      const roleId = colorSelect ? Math.max(0, Array.from(colorSelect.options).findIndex((option) => Number(option.value) === Number(colorSelect.value))) : 0; // 將外觀顏色選項轉成角色編號
      socket.emit('join', { nickname, roleId }, (result) => { // 傳送暱稱與角色編號加入房間
        if (result && result.ok) { joined = true; statusElement.textContent = `已加入遊戲：${nickname}`; } // 顯示加入成功
        else statusElement.textContent = result ? result.error : '加入遊戲失敗'; // 顯示加入失敗原因
      }); // join 傳送結束
    } // 首次加入判斷結束
    if (joined && scene3D.player && scene3D.player.group) { // 玩家已加入且角色模型存在時同步位置
      const position = scene3D.player.group.position; // 取得本機玩家目前位置
      socket.emit('move', { x: position.x, z: position.z, facing: scene3D.player.group.rotation.y }); // 傳送位置與面向至伺服器
    } // 位置同步判斷結束
  }, 100); // 每 0.1 秒執行一次本機位置同步
})(); // 多人連線程式結束
