class PlatformScene3D { // 定義負責建立與更新 Three.js 3D 場景的類別
  constructor(container) { // 建構函式，接收掛載 3D 畫布的容器元素
    this.container = container || document.body; // 設定容器，預設為 document.body
    this.width = window.innerWidth; // 記錄目前視窗寬度
    this.height = window.innerHeight; // 記錄目前視窗高度

    this.viewSize = 40; // 儲存控制縮放比例的 viewSize 基準值
    this.minViewSize = 12; // 限制 viewSize 縮放最小值（放大上限）
    this.maxViewSize = 80; // 限制 viewSize 縮放最大值（縮小上限）
    this.baseCameraDistance = 52; // 對應預設 viewSize 的攝影機距離基準值

    this.azimuth = Math.PI * 0.25; // 水平方位角（右前方約 45 度）
    this.elevation = Math.PI * 0.28; // 俯仰角（由上往下看約 50 度）
    this.minElevation = 0.15; // 限制最小俯仰角，避免攝影機鑽入水面
    this.maxElevation = Math.PI * 0.46; // 限制最大俯仰角

    this.isLeftDragging = false; // 記錄目前是否正在按住滑鼠左鍵拖曳
    this.dragMovedDistance = 0; // 記錄本次滑鼠左鍵按住期間的滑鼠位移量
    this.lastMouseX = 0; // 記錄前一次拖曳時的滑鼠 X 座標
    this.lastMouseY = 0; // 記錄前一次拖曳時的滑鼠 Y 座標

    this.targetFov = 45; // 目標視野角度（50°～20°）
    this.clock = new THREE.Clock(); // 建立計時器計算每影格經過的時間 delta
    this.raycaster = new THREE.Raycaster(); // 建立射線投射器計算滑鼠點擊地面座標

    this.platforms = []; // 儲存中央 1 座＋周圍 5 座方形平台資料
    this.bridges = []; // 儲存連接平台的橋樑資料
    this.obstacles = []; // 儲存不可穿過的障礙物
    this.animatedProps = []; // 儲存會隨時間擺動的設施（如鞦韆）
    this.animatedAgents = []; // 儲存所有 NPC 行人與騎腳踏車路人
    this.remotePlayers = new Map(); // 儲存其他連線玩家的 3D 角色模型
    this.waypoints = []; // 儲存平台路徑節點座標
    this.waypointGraph = new Map(); // 儲存節點相連關係

    this.stampStations = []; // 儲存 5 個集章點與數學選擇題資料
    this.activeStampId = null; // 記錄目前正在作答的集章點 ID
    this.lastTriggeredStampId = null; // 記錄最近觸發過的集章點 ID
    this.onOpenStampQuestion = null; // 開啟數學選擇題面板的回呼函式

    this.player = null; // 儲存玩家角色與跟隨寵物資料
    this.playerTargetPos = null; // 儲存玩家滑鼠點擊目標點
    this.keyMoveInput = { x: 0, z: 0 }; // 儲存方向鍵輸入向量
    this.playerNickname = '小島探險家'; // 儲存玩家暱稱
    this.playerMovingState = false; // 記錄玩家目前是否正在移動
    this.isGameStarted = false; // 記錄玩家是否已開始遊戲

    this.colorPalette = [ // 供隨機外觀挑選的色彩池
      0xf4f7fb, 0x3b5998, 0xff6b6b, 0xffbe0b, 0x4ecdc4,
      0x8338ec, 0x8d6e63, 0x2b3a4a, 0xff8fab, 0x52b788
    ]; // 色彩池結束

    this.hairPalette = [ // 深褐與深灰髮色池
      0x3b2820, 0x4a3525, 0x4e4b47, 0x2d2a32, 0x6b442a
    ]; // 髮色池結束

    this.initScene(); // 初始化場景、攝影機、渲染器與燈光
    this.initWater(); // 建立淡藍色水面
    this.initPlatformsAndBridges(); // 建立中央主島、周圍 5 島與連接橋樑
    this.initPropsOnPlatforms(); // 在島上建立建築、遊樂設施、樹木、長椅與路燈
    this.initStampStations(); // 在 5 座周圍島嶼建立集章點與數學題目
    this.initNavigationGraph(); // 建立點到點移動路徑網路
    this.initAgents(); // 建立 NPC 行人與騎腳踏車路人
    this.updateCameraTransform(); // 更新攝影機位置
  } // 建構函式結束

  pickRandom(arr) { // 從陣列隨機挑選一個元素
    return arr[Math.floor(Math.random() * arr.length)]; // 回傳隨機元素
  } // pickRandom 結束

  generateRandomCharacterStyle() { // 隨機產生角色外觀設定
    const hairLength = this.pickRandom(['short', 'medium', 'long']); // 隨機髮型長度
    const hasHat = Math.random() < 0.55; // 隨機是否戴帽
    return { // 回傳外觀設定物件
      hairLength, // 髮型長度
      hasHat, // 是否有帽子
      hatColor: this.pickRandom(this.colorPalette), // 帽子顏色
      shirtColor: this.pickRandom(this.colorPalette), // 上衣顏色
      pantsColor: this.pickRandom(this.colorPalette), // 褲子顏色
      hairColor: this.pickRandom(this.hairPalette) // 髮色
    }; // 回傳物件結束
  } // generateRandomCharacterStyle 結束

  setArrowMoveInput(x, z) { // 設定方向鍵輸入向量
    this.keyMoveInput.x = x; // 記錄左右輸入
    this.keyMoveInput.z = z; // 記錄前後輸入
    if (x !== 0 || z !== 0) { // 按下方向鍵時清除滑鼠點擊目標
      this.playerTargetPos = null; // 清空點擊目標點
    } // 條件判斷結束
  } // setArrowMoveInput 結束

  getCurrentLocationLabel() { // 取得玩家目前所在的島嶼、橋樑或區域描述
    if (!this.player || !this.player.group) return '中央主島'; // 未建立玩家時回傳預設位置
    const px = this.player.group.position.x; // 玩家 X
    const pz = this.player.group.position.z; // 玩家 Z

    for (let i = 0; i < this.bridges.length; i++) { // 檢查是否走在橋樑上
      const b = this.bridges[i]; // 取得橋樑資料
      const abx = b.pBx - b.pAx; // 橋樑 X 向量
      const abz = b.pBz - b.pAz; // 橋樑 Z 向量
      const lenSq = abx * abx + abz * abz; // 長度平方
      if (lenSq > 0.0001) { // 確認線段有效
        const t = ((px - b.pAx) * abx + (pz - b.pAz) * abz) / lenSq; // 投影比例
        if (t >= -0.05 && t <= 1.05) { // 在橋樑範圍內
          const projX = b.pAx + t * abx; // 投影點 X
          const projZ = b.pAz + t * abz; // 投影點 Z
          if (Math.hypot(px - projX, pz - projZ) <= b.halfWidth + 0.35) { // 在橋寬內
            return '靠近黃欄杆橋'; // 回傳橋樑位置描述
          } // 橋寬判斷結束
        } // 範圍判斷結束
      } // 有效線段判斷結束
    } // 橋樑迴圈結束

    for (let i = 0; i < this.platforms.length; i++) { // 檢查位於哪一座島嶼
      const p = this.platforms[i]; // 取得島嶼資料
      const half = p.size * 0.5 + 0.4; // 島嶼半邊長容許值
      if (Math.abs(px - p.x) <= half && Math.abs(pz - p.z) <= half) { // 若在該島嶼範圍
        return p.name; // 回傳島嶼名稱
      } // 島嶼範圍判斷結束
    } // 島嶼迴圈結束

    return '小島探索區'; // 預設區域描述
  } // getCurrentLocationLabel 結束

  getPlayerStatusText() { // 取得玩家目前的行動狀態文字
    if (!this.isGameStarted || !this.player) return '尚未開始'; // 未開始狀態
    if (this.activeStampId !== null) return '正在挑戰數學題'; // 作答中狀態
    if (this.playerMovingState) return '步行移動中（前往目標）'; // 移動中狀態
    return '站立待機中（點擊地圖移動）'; // 待機中狀態
  } // getPlayerStatusText 結束

  startPlayerGame(config) { // 依開局設定建立玩家角色與寵物
    this.playerNickname = (config.nickname && config.nickname.trim()) ? config.nickname.trim() : '小島探險家'; // 設定玩家暱稱
    const playerStyle = { // 整理玩家外觀
      hairLength: config.hairLength || 'medium', // 髮型長短
      hasHat: Boolean(config.hasHat), // 是否有帽子
      hatColor: config.hatColor || 0xffbe0b, // 帽子顏色
      shirtColor: config.shirtColor || 0xff6b6b, // 上衣顏色
      pantsColor: config.pantsColor || 0x3b2f2f, // 褲子顏色
      hairColor: config.hairColor || 0x3b2820 // 髮色
    }; // 外觀設定結束

    if (this.player && this.player.group) { // 移除舊玩家模型
      this.scene.remove(this.player.group); // 從場景移除
    } // 移除舊玩家結束
    if (this.player && this.player.petGroup) { // 移除舊寵物模型
      this.scene.remove(this.player.petGroup); // 從場景移除
    } // 移除舊寵物結束

    const walker = this.createWalker(playerStyle, true); // 建立玩家模型
    const startPos = new THREE.Vector3(0, this.platforms[0].topY, 2.3); // 放置於中央主島中心房子前方空地
    walker.group.position.copy(startPos); // 設定初始座標
    this.scene.add(walker.group); // 加入 3D 場景

    const petSideSign = config.petSide === 'left' ? -1 : 1; // 決定寵物在左側或右側
    let petObj = null; // 寵物物件
    if (config.hasPet) { // 若攜帶寵物
      const petType = config.petType || 'dog'; // 寵物類型
      petObj = this.createReferencePet(petType); // 建立寵物模型
      petObj.group.position.set(startPos.x + petSideSign * 0.78, startPos.y, startPos.z - 0.25); // 初始位置
      petObj.group.rotation.y = walker.group.rotation.y; // 初始朝向
      this.scene.add(petObj.group); // 加入 3D 場景
    } // 寵物建立結束

    this.player = { // 儲存玩家狀態
      ...walker, // 展開角色屬性
      radius: 0.42, // 碰撞半徑
      speed: 4.2, // 移動速度
      petSideSign, // 寵物側邊方向
      petGroup: petObj ? petObj.group : null, // 寵物群組
      petEarLeft: petObj ? petObj.leftEar : null, // 左耳
      petEarRight: petObj ? petObj.rightEar : null, // 右耳
      petTail: petObj ? petObj.tail : null, // 尾巴
      petPhase: 0 // 寵物動畫相位
    }; // 玩家狀態結束

    this.playerTargetPos = null; // 清空目標點
    this.keyMoveInput = { x: 0, z: 0 }; // 清空按鍵輸入
    this.playerMovingState = false; // 重設移動狀態
    this.activeStampId = null; // 重設作答題目 ID
    this.lastTriggeredStampId = null; // 重設觸發記錄
    this.isGameStarted = true; // 標記遊戲已開始
  } // startPlayerGame 結束

  syncRemotePlayers(playersList) { // 同步其他連線玩家在 3D 場景中的位置與外觀
    if (!Array.isArray(playersList) || !this.scene) return; // 確認資料有效
    const myId = typeof window.mySocketId === 'string' ? window.mySocketId : null; // 取得自己的 Socket ID
    const activeIds = new Set(); // 記錄目前在線的玩家 ID

    playersList.forEach((pData) => { // 逐一處理伺服器廣播的玩家
      if (!pData || !pData.id || pData.id === myId) return; // 略過自己
      activeIds.add(pData.id); // 加入在線集合

      let remoteObj = this.remotePlayers.get(pData.id); // 查詢既有遠端玩家模型
      if (!remoteObj) { // 若尚未建立則建立新遠端玩家
        const style = { // 依 roleId 決定外觀色彩
          hairLength: ['short', 'medium', 'long'][Math.abs(pData.roleId || 0) % 3], // 髮長
          hasHat: (pData.roleId || 0) % 2 === 0, // 是否有帽
          hatColor: this.colorPalette[Math.abs(pData.roleId || 0) % this.colorPalette.length], // 帽色
          shirtColor: this.colorPalette[Math.abs((pData.roleId || 0) + 2) % this.colorPalette.length], // 衣色
          pantsColor: this.colorPalette[Math.abs((pData.roleId || 0) + 5) % this.colorPalette.length], // 褲色
          hairColor: this.hairPalette[Math.abs(pData.roleId || 0) % this.hairPalette.length] // 髮色
        }; // 遠端玩家外觀結束
        const walker = this.createWalker(style, false); // 建立走路模型
        this.scene.add(walker.group); // 加入場景
        remoteObj = { // 建立遠端玩家物件
          walker, // 角色模型
          nickname: pData.nickname || '玩家', // 玩家暱稱
          lastX: pData.x || 0, // 上次 X
          lastZ: pData.z || 0 // 上次 Z
        }; // 遠端玩家物件結束
        this.remotePlayers.set(pData.id, remoteObj); // 存入 Map
      } // 建立新遠端玩家結束

      const surface = this.isWalkableSurface(pData.x || 0, pData.z || 0, 0.1); // 取得該座標所在高度
      const movedDist = Math.hypot((pData.x || 0) - remoteObj.lastX, (pData.z || 0) - remoteObj.lastZ); // 計算位移量
      remoteObj.walker.group.position.set(pData.x || 0, surface.y, pData.z || 0); // 更新位置
      remoteObj.walker.group.rotation.y = pData.facing || 0; // 更新朝向
      remoteObj.nickname = pData.nickname || remoteObj.nickname; // 更新暱稱
      remoteObj.lastX = pData.x || 0; // 記錄最新 X
      remoteObj.lastZ = pData.z || 0; // 記錄最新 Z

      if (movedDist > 0.01) { // 若有移動則擺動雙腿
        remoteObj.walker.phase += 0.35; // 推進步態
        const swing = Math.sin(remoteObj.walker.phase) * 0.6; // 擺腿幅度
        remoteObj.walker.leftLegPivot.rotation.x = swing; // 左腿
        remoteObj.walker.rightLegPivot.rotation.x = -swing; // 右腿
      } else { // 靜止時腿部回正
        remoteObj.walker.leftLegPivot.rotation.x = 0; // 左腿回正
        remoteObj.walker.rightLegPivot.rotation.x = 0; // 右腿回正
      } // 步態判斷結束
    }); // 玩家迴圈結束

    for (const [id, obj] of this.remotePlayers.entries()) { // 移除已離線的玩家模型
      if (!activeIds.has(id)) { // 若不在目前在線清單
        this.scene.remove(obj.walker.group); // 從 3D 場景移除
        this.remotePlayers.delete(id); // 從 Map 刪除
      } // 離線判斷結束
    } // 清理迴圈結束
  } // syncRemotePlayers 結束

  createReferencePet(petType = 'dog') { // 建立跟隨寵物模型
    const petGroup = new THREE.Group(); // 寵物群組

    let furColor = 0xffffff; // 毛色
    let accentColor = 0x3b5998; // 點綴色
    if (petType === 'cat') { // 小貓
      furColor = 0xfff8e7; // 奶油白
      accentColor = 0xffb703; // 橘黃
    } else if (petType === 'rabbit') { // 小兔
      furColor = 0xfaf0e6; // 米白
      accentColor = 0xffccd5; // 粉嫩
    } // 類型判斷結束

    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.65 }); // 毛髮材質
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55 }); // 點綴材質
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xff9aa2, roughness: 0.6 }); // 腮紅材質
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2c2530, roughness: 0.3 }); // 眼睛材質

    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.44), furMat); // 身體
    bodyMesh.position.set(0, 0.24, 0); // 位置
    bodyMesh.castShadow = true; // 陰影
    petGroup.add(bodyMesh); // 加入群組

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), furMat); // 頭部
    headMesh.scale.set(1.08, 0.98, 1.02); // 圓頭比例
    headMesh.position.set(0, 0.52, 0.14); // 位置
    headMesh.castShadow = true; // 陰影
    petGroup.add(headMesh); // 加入群組

    const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8); // 眼睛幾何體
    const lEye = new THREE.Mesh(eyeGeo, eyeMat); // 左眼
    lEye.position.set(-0.085, 0.54, 0.365); // 左眼位置
    petGroup.add(lEye); // 加入群組

    const rEye = new THREE.Mesh(eyeGeo, eyeMat); // 右眼
    rEye.position.set(0.085, 0.54, 0.365); // 右眼位置
    petGroup.add(rEye); // 加入群組

    const cheekGeo = new THREE.SphereGeometry(0.038, 8, 8); // 腮紅幾何體
    const lCheek = new THREE.Mesh(cheekGeo, cheekMat); // 左腮紅
    lCheek.position.set(-0.135, 0.48, 0.34); // 左腮紅位置
    petGroup.add(lCheek); // 加入群組

    const rCheek = new THREE.Mesh(cheekGeo, cheekMat); // 右腮紅
    rCheek.position.set(0.135, 0.48, 0.34); // 右腮紅位置
    petGroup.add(rCheek); // 加入群組

    let leftEar = null; // 左耳
    let rightEar = null; // 右耳

    if (petType === 'rabbit') { // 兔耳
      const rabbitEarGeo = new THREE.CylinderGeometry(0.045, 0.065, 0.38, 10); // 兔耳幾何體
      leftEar = new THREE.Mesh(rabbitEarGeo, furMat); // 左兔耳
      leftEar.position.set(-0.11, 0.86, 0.12); // 位置
      leftEar.rotation.z = 0.12; // 角度
      leftEar.castShadow = true; // 陰影
      petGroup.add(leftEar); // 加入群組

      rightEar = new THREE.Mesh(rabbitEarGeo, furMat); // 右兔耳
      rightEar.position.set(0.11, 0.86, 0.12); // 位置
      rightEar.rotation.z = -0.12; // 角度
      rightEar.castShadow = true; // 陰影
      petGroup.add(rightEar); // 加入群組
    } else if (petType === 'cat') { // 貓耳
      const catEarGeo = new THREE.CylinderGeometry(0.015, 0.095, 0.16, 4); // 貓耳幾何體
      leftEar = new THREE.Mesh(catEarGeo, accentMat); // 左貓耳
      leftEar.position.set(-0.14, 0.74, 0.13); // 位置
      leftEar.rotation.z = 0.25; // 角度
      leftEar.castShadow = true; // 陰影
      petGroup.add(leftEar); // 加入群組

      rightEar = new THREE.Mesh(catEarGeo, accentMat); // 右貓耳
      rightEar.position.set(0.14, 0.74, 0.13); // 位置
      rightEar.rotation.z = -0.25; // 角度
      rightEar.castShadow = true; // 陰影
      petGroup.add(rightEar); // 加入群組
    } else { // 狗耳與小帽
      const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.08, 14), accentMat); // 小帽
      capMesh.position.set(0, 0.72, 0.13); // 位置
      capMesh.castShadow = true; // 陰影
      petGroup.add(capMesh); // 加入群組

      const dogEarGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.32, 10); // 狗耳幾何體
      leftEar = new THREE.Mesh(dogEarGeo, furMat); // 左垂耳
      leftEar.position.set(-0.24, 0.42, 0.12); // 位置
      leftEar.rotation.z = 0.25; // 角度
      leftEar.castShadow = true; // 陰影
      petGroup.add(leftEar); // 加入群組

      rightEar = new THREE.Mesh(dogEarGeo, furMat); // 右垂耳
      rightEar.position.set(0.24, 0.42, 0.12); // 位置
      rightEar.rotation.z = -0.25; // 角度
      rightEar.castShadow = true; // 陰影
      petGroup.add(rightEar); // 加入群組
    } // 耳朵建立結束

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), accentMat); // 小尾巴
    tail.position.set(0, 0.3, -0.25); // 位置
    tail.castShadow = true; // 陰影
    petGroup.add(tail); // 加入群組

    const legGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.14, 8); // 短腿幾何體
    [[-0.12, 0.07, 0.14], [0.12, 0.07, 0.14], [-0.12, 0.07, -0.14], [0.12, 0.07, -0.14]].forEach(([lx, ly, lz]) => { // 建立四隻短腿
      const leg = new THREE.Mesh(legGeo, furMat); // 腿部網格
      leg.position.set(lx, ly, lz); // 座標
      leg.castShadow = true; // 陰影
      petGroup.add(leg); // 加入群組
    }); // 短腿迴圈結束

    return { group: petGroup, leftEar, rightEar, tail }; // 回傳寵物物件
  } // createReferencePet 結束

  initScene() { // 初始化 Three.js 場景、攝影機、渲染器與燈光
    this.scene = new THREE.Scene(); // 建立場景
    this.scene.background = new THREE.Color(0xdff3ff); // 淡藍天空背景
    this.scene.fog = new THREE.FogExp2(0xdff3ff, 0.0045); // 景深霧效

    const aspect = this.width / Math.max(1, this.height); // 螢幕寬高比
    this.camera = new THREE.PerspectiveCamera(this.targetFov, aspect, 0.1, 350); // 透視攝影機

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); // WebGL 渲染器
    this.renderer.setSize(this.width, this.height); // 設定渲染尺寸
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // 像素比上限 2
    this.renderer.shadowMap.enabled = true; // 啟用陰影
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; // 柔和陰影
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; // 色調映射
    this.renderer.toneMappingExposure = 1.05; // 曝光調整

    this.renderer.domElement.style.position = 'fixed'; // 固定定位
    this.renderer.domElement.style.top = '0'; // 頂部對齊
    this.renderer.domElement.style.left = '0'; // 左側對齊
    this.renderer.domElement.style.zIndex = '0'; // 置於底層
    this.container.appendChild(this.renderer.domElement); // 加入容器

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7ec8e3, 0.75); // 半球光
    hemiLight.position.set(0, 50, 0); // 光源位置
    this.scene.add(hemiLight); // 加入場景

    const dirLight = new THREE.DirectionalLight(0xfff8e7, 1.35); // 方向光
    dirLight.position.set(28, 42, 24); // 光源位置
    dirLight.castShadow = true; // 投射陰影
    dirLight.shadow.mapSize.width = 2048; // 陰影貼圖寬度
    dirLight.shadow.mapSize.height = 2048; // 陰影貼圖高度
    dirLight.shadow.camera.near = 5; // 近裁切
    dirLight.shadow.camera.far = 150; // 遠裁切
    const shadowBound = 42; // 陰影範圍
    dirLight.shadow.camera.left = -shadowBound; // 左界
    dirLight.shadow.camera.right = shadowBound; // 右界
    dirLight.shadow.camera.top = shadowBound; // 上界
    dirLight.shadow.camera.bottom = -shadowBound; // 下界
    dirLight.shadow.bias = -0.0005; // 陰影偏移
    dirLight.shadow.radius = 3.5; // 陰影擴散
    this.scene.add(dirLight); // 加入場景
  } // initScene 結束

  createHazardStripeTexture() { // 建立平台側面黃黑斜條紋貼圖
    const canvas = document.createElement('canvas'); // 建立 Canvas
    canvas.width = 256; // 寬度
    canvas.height = 64; // 高度
    const ctx = canvas.getContext('2d'); // 2D 上下文

    ctx.fillStyle = '#f5c400'; // 警戒黃
    ctx.fillRect(0, 0, canvas.width, canvas.height); // 填滿底色

    ctx.fillStyle = '#1e2229'; // 深黑條紋
    const stripeWidth = 24; // 條紋寬度
    for (let x = -canvas.height; x < canvas.width + canvas.height; x += stripeWidth * 2) { // 繪製斜條紋
      ctx.beginPath(); // 開始路徑
      ctx.moveTo(x, 0); // 左上
      ctx.lineTo(x + stripeWidth, 0); // 右上
      ctx.lineTo(x + stripeWidth - canvas.height, canvas.height); // 右下
      ctx.lineTo(x - canvas.height, canvas.height); // 左下
      ctx.closePath(); // 封閉路徑
      ctx.fill(); // 填滿
    } // 迴圈結束

    const texture = new THREE.CanvasTexture(canvas); // 轉為貼圖
    texture.wrapS = THREE.RepeatWrapping; // 水平重複
    texture.wrapT = THREE.RepeatWrapping; // 垂直重複
    texture.repeat.set(3, 1); // 重複次數
    texture.anisotropy = 4; // 非等向性過濾
    return texture; // 回傳貼圖
  } // createHazardStripeTexture 結束

  initWater() { // 建立淡藍色水面
    const waterGeo = new THREE.PlaneGeometry(260, 260, 64, 64); // 水面平面
    waterGeo.rotateX(-Math.PI / 2); // 水平朝上

    const waterMat = new THREE.MeshStandardMaterial({ // 水面材質
      color: 0x8fd8f8, // 淡藍水色
      roughness: 0.25, // 粗糙度
      metalness: 0.1, // 金屬度
      transparent: true, // 透明
      opacity: 0.92 // 不透明度
    }); // 材質結束

    this.waterMesh = new THREE.Mesh(waterGeo, waterMat); // 水面網格
    this.waterMesh.position.y = 0; // 水面高度
    this.waterMesh.receiveShadow = true; // 接收陰影
    this.scene.add(this.waterMesh); // 加入場景
  } // initWater 結束

  initPlatformsAndBridges() { // 建立中央 1 座與周圍 5 座方形平台及連接橋樑
    const stripeTex = this.createHazardStripeTexture(); // 黃黑斜紋貼圖
    const sideMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.55, metalness: 0.1 }); // 側面材質
    const topMat = new THREE.MeshStandardMaterial({ color: 0xeef3f7, roughness: 0.75, metalness: 0.05 }); // 頂面材質

    const ringRadius = 20.5; // 外圍五島半徑
    const platformConfigs = [ // 平台設定
      { name: '中央主島', x: 0, z: 0, size: 19.5, height: 1.4, phase: 0.0, isCenter: true } // 中央主島
    ]; // 設定陣列起點

    for (let k = 0; k < 5; k++) { // 建立 5 座周圍島嶼
      const angle = -Math.PI * 0.5 + (k * Math.PI * 2) / 5; // 角度
      platformConfigs.push({ // 加入設定
        name: `第 ${k + 1} 號島`, // 島名
        x: Math.cos(angle) * ringRadius, // X 座標
        z: Math.sin(angle) * ringRadius, // Z 座標
        size: 9.8, // 邊長
        height: 1.4, // 厚度
        phase: (k + 1) * 1.1, // 浮動相位
        isCenter: false, // 周圍島嶼
        angle // 角度
      }); // 加入結束
    } // 迴圈結束

    const materialsOrder = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]; // 六面材質順序

    platformConfigs.forEach((cfg) => { // 逐一建立平台
      const group = new THREE.Group(); // 平台群組
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(cfg.size, cfg.height, cfg.size), materialsOrder); // 平台網格
      mesh.position.y = cfg.height * 0.5; // 底部對齊群組原點
      mesh.castShadow = true; // 投射陰影
      mesh.receiveShadow = true; // 接收陰影
      group.add(mesh); // 加入群組

      group.position.set(cfg.x, 0.15, cfg.z); // 初始位置
      this.scene.add(group); // 加入場景

      this.platforms.push({ // 記錄平台資訊
        ...cfg, // 展開設定
        group, // 群組參照
        topY: 0.15 + cfg.height // 頂面世界高度
      }); // 存入陣列
    }); // 平台迴圈結束

    const centerPlatform = this.platforms[0]; // 中央主島
    for (let i = 1; i < this.platforms.length; i++) { // 連接中央主島與周圍 5 島
      this.createBridgeBetween(centerPlatform, this.platforms[i]); // 建立橋樑
    } // 橋樑迴圈結束
  } // initPlatformsAndBridges 結束

  getSquareBoundaryDistance(size, dirX, dirZ) { // 計算方形中心沿方向到邊界的距離
    const half = size * 0.5; // 半邊長
    const absX = Math.max(0.0001, Math.abs(dirX)); // |dirX|
    const absZ = Math.max(0.0001, Math.abs(dirZ)); // |dirZ|
    return Math.min(half / absX, half / absZ); // 回傳交點距離
  } // getSquareBoundaryDistance 結束

  createBridgeBetween(pA, pB) { // 建立連接兩座方形平台的橋面與黃色欄杆
    const dx = pB.x - pA.x; // X 差
    const dz = pB.z - pA.z; // Z 差
    const totalDist = Math.hypot(dx, dz); // 總距離
    if (totalDist < 0.001) return; // 距離過小略過

    const dirX = dx / totalDist; // 單位 X
    const dirZ = dz / totalDist; // 單位 Z

    const edgeDistA = this.getSquareBoundaryDistance(pA.size, dirX, dirZ); // A 邊界距離
    const edgeDistB = this.getSquareBoundaryDistance(pB.size, -dirX, -dirZ); // B 邊界距離

    const overlapEachSide = 0.65; // 兩端深入島面重疊量
    const rawGap = Math.max(0.4, totalDist - (edgeDistA + edgeDistB)); // 淨空跨距
    const bridgeLen = rawGap + overlapEachSide * 2; // 橋面總長

    const startDistFromA = edgeDistA - overlapEachSide; // 起點距 A
    const endDistFromA = totalDist - (edgeDistB - overlapEachSide); // 終點距 A
    const midDistFromA = (startDistFromA + endDistFromA) * 0.5; // 中心距 A

    const midX = pA.x + dirX * midDistFromA; // 橋中心 X
    const midZ = pA.z + dirZ * midDistFromA; // 橋中心 Z
    const surfaceY = Math.min(pA.topY, pB.topY); // 橋面高度

    const bridgeWidth = 2.4; // 橋寬
    const bridgeThickness = 0.25; // 橋厚

    const bridgeGroup = new THREE.Group(); // 橋樑群組
    bridgeGroup.position.set(midX, surfaceY - bridgeThickness * 0.5, midZ); // 位置
    bridgeGroup.rotation.y = Math.atan2(dirX, dirZ); // 旋轉對齊

    const deckMesh = new THREE.Mesh( // 橋面網格
      new THREE.BoxGeometry(bridgeWidth, bridgeThickness, bridgeLen), // 幾何體
      new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.8 }) // 木質色
    ); // 橋面建立結束
    deckMesh.castShadow = true; // 投射陰影
    deckMesh.receiveShadow = true; // 接收陰影
    bridgeGroup.add(deckMesh); // 加入群組

    const railYellowMat = new THREE.MeshStandardMaterial({ color: 0xffd000, roughness: 0.4, metalness: 0.15 }); // 黃色欄杆材質
    const railHeight = 0.85; // 欄杆高
    const postRadius = 0.06; // 立柱半徑
    const sideOffsets = [-bridgeWidth * 0.5 + 0.1, bridgeWidth * 0.5 - 0.1]; // 左右偏移
    const railSpanLen = Math.max(0.8, bridgeLen - overlapEachSide * 1.4); // 橫桿長度
    const postCount = Math.max(4, Math.round(railSpanLen / 1.5) + 1); // 立柱數量

    sideOffsets.forEach((xOff) => { // 左右兩側欄杆
      const topBarGeo = new THREE.CylinderGeometry(0.055, 0.055, railSpanLen, 10); // 上橫桿
      topBarGeo.rotateX(Math.PI / 2); // 沿 Z 軸
      const topBar = new THREE.Mesh(topBarGeo, railYellowMat); // 網格
      topBar.position.set(xOff, bridgeThickness * 0.5 + railHeight, 0); // 位置
      topBar.castShadow = true; // 陰影
      bridgeGroup.add(topBar); // 加入群組

      const midBarGeo = new THREE.CylinderGeometry(0.04, 0.04, railSpanLen, 8); // 中橫桿
      midBarGeo.rotateX(Math.PI / 2); // 沿 Z 軸
      const midBar = new THREE.Mesh(midBarGeo, railYellowMat); // 網格
      midBar.position.set(xOff, bridgeThickness * 0.5 + railHeight * 0.5, 0); // 位置
      midBar.castShadow = true; // 陰影
      bridgeGroup.add(midBar); // 加入群組

      for (let k = 0; k < postCount; k++) { // 立柱
        const t = postCount === 1 ? 0 : k / (postCount - 1) - 0.5; // 比例位置
        const postMesh = new THREE.Mesh(new THREE.CylinderGeometry(postRadius, postRadius, railHeight, 10), railYellowMat); // 立柱網格
        postMesh.position.set(xOff, bridgeThickness * 0.5 + railHeight * 0.5, t * railSpanLen); // 位置
        postMesh.castShadow = true; // 陰影
        bridgeGroup.add(postMesh); // 加入群組
      } // 立柱迴圈結束
    }); // 左右欄杆迴圈結束

    this.scene.add(bridgeGroup); // 加入場景

    const startWorldX = pA.x + dirX * (edgeDistA - 0.2); // 起點 X
    const startWorldZ = pA.z + dirZ * (edgeDistA - 0.2); // 起點 Z
    const endWorldX = pA.x + dirX * (totalDist - edgeDistB + 0.2); // 終點 X
    const endWorldZ = pA.z + dirZ * (totalDist - edgeDistB + 0.2); // 終點 Z
    const halfWidth = bridgeWidth * 0.44; // 可走半寬

    this.bridges.push({ // 存入 bridges
      pAx: startWorldX, pAz: startWorldZ, // 起點
      pBx: endWorldX, pBz: endWorldZ, // 終點
      halfWidth, // 半寬
      minX: Math.min(startWorldX, endWorldX) - halfWidth, // 包圍盒 minX
      maxX: Math.max(startWorldX, endWorldX) + halfWidth, // 包圍盒 maxX
      minZ: Math.min(startWorldZ, endWorldZ) - halfWidth, // 包圍盒 minZ
      maxZ: Math.max(startWorldZ, endWorldZ) + halfWidth, // 包圍盒 maxZ
      y: surfaceY // 高度
    }); // 存入結束
  } // createBridgeBetween 結束

  createPolyTree(usePurpleFoliage = false, scale = 1) { // 建立多邊形樹
    const treeGroup = new THREE.Group(); // 樹群組
    const trunkHeight = 1.5 * scale; // 樹幹高
    const trunkMesh = new THREE.Mesh( // 樹幹
      new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, trunkHeight, 7), // 幾何體
      new THREE.MeshStandardMaterial({ color: 0x7a4b2a, roughness: 0.85, flatShading: true }) // 材質
    ); // 樹幹結束
    trunkMesh.position.y = trunkHeight * 0.5; // 位置
    trunkMesh.castShadow = true; // 陰影
    trunkMesh.receiveShadow = true; // 接收陰影
    treeGroup.add(trunkMesh); // 加入群組

    const palette = usePurpleFoliage ? [0x9b5de5, 0xb57edc, 0x7b2cbf] : [0x4caf50, 0x66bb6a, 0x388e3c]; // 樹冠色票
    const foliageSpecs = [ // 三顆多面體球
      { radius: 0.95 * scale, x: 0, y: trunkHeight + 0.65 * scale, z: 0, detail: 0, color: palette[0] }, // 大球
      { radius: 0.68 * scale, x: 0.55 * scale, y: trunkHeight + 0.35 * scale, z: 0.32 * scale, detail: 1, color: palette[1] }, // 中球
      { radius: 0.5 * scale, x: -0.48 * scale, y: trunkHeight + 0.25 * scale, z: -0.35 * scale, detail: 0, color: palette[2] } // 小球
    ]; // 樹冠規格結束

    foliageSpecs.forEach((spec, index) => { // 建立樹冠
      const ballMesh = new THREE.Mesh( // 多面體球
        new THREE.IcosahedronGeometry(spec.radius, spec.detail), // 幾何體
        new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.7, flatShading: true }) // 材質
      ); // 樹冠球結束
      ballMesh.position.set(spec.x, spec.y, spec.z); // 位置
      ballMesh.rotation.set(index * 0.5, index * 0.8, index * 0.3); // 旋轉
      ballMesh.castShadow = true; // 陰影
      ballMesh.receiveShadow = true; // 接收陰影
      treeGroup.add(ballMesh); // 加入群組
    }); // 迴圈結束

    return treeGroup; // 回傳樹群組
  } // createPolyTree 結束

  createBench() { // 建立長椅
    const benchGroup = new THREE.Group(); // 長椅群組
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xd98a3c, roughness: 0.7 }); // 木材
    const legMat = new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.5, metalness: 0.4 }); // 椅腳

    const seatMesh = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 0.65), woodMat); // 椅座
    seatMesh.position.set(0, 0.52, 0); // 位置
    seatMesh.castShadow = true; // 陰影
    seatMesh.receiveShadow = true; // 接收陰影
    benchGroup.add(seatMesh); // 加入群組

    const backMesh = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 0.12), woodMat); // 椅背
    backMesh.position.set(0, 0.85, -0.26); // 位置
    backMesh.rotation.x = -0.18; // 傾斜
    backMesh.castShadow = true; // 陰影
    backMesh.receiveShadow = true; // 接收陰影
    benchGroup.add(backMesh); // 加入群組

    const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.52, 8); // 椅腳幾何體
    [[-0.82, 0.26, 0.22], [0.82, 0.26, 0.22], [-0.82, 0.26, -0.22], [0.82, 0.26, -0.22]].forEach(([lx, ly, lz]) => { // 四隻椅腳
      const legMesh = new THREE.Mesh(legGeo, legMat); // 椅腳
      legMesh.position.set(lx, ly, lz); // 座標
      legMesh.castShadow = true; // 陰影
      benchGroup.add(legMesh); // 加入群組
    }); // 迴圈結束

    return benchGroup; // 回傳長椅
  } // createBench 結束

  createStreetLamp() { // 建立路燈
    const lampGroup = new THREE.Group(); // 路燈群組
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.45, metalness: 0.6 }); // 燈桿材質
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd166, emissiveIntensity: 0.85, roughness: 0.2 }); // 燈罩材質

    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.55), poleMat); // 底座
    baseMesh.position.y = 0.11; // 位置
    baseMesh.castShadow = true; // 陰影
    baseMesh.receiveShadow = true; // 接收陰影
    lampGroup.add(baseMesh); // 加入群組

    const poleHeight = 3.2; // 燈桿高
    const poleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, poleHeight, 10), poleMat); // 燈桿
    poleMesh.position.y = 0.22 + poleHeight * 0.5; // 位置
    poleMesh.castShadow = true; // 陰影
    lampGroup.add(poleMesh); // 加入群組

    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.09, 0.09), poleMat); // 燈臂
    armMesh.position.set(0.35, 0.22 + poleHeight, 0); // 位置
    armMesh.castShadow = true; // 陰影
    lampGroup.add(armMesh); // 加入群組

    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), bulbMat); // 燈罩
    bulbMesh.position.set(0.72, 0.22 + poleHeight - 0.14, 0); // 位置
    lampGroup.add(bulbMesh); // 加入群組

    return lampGroup; // 回傳路燈
  } // createStreetLamp 結束

  createHouse(wallColor = 0xfff1d0, roofColor = 0xe07a5f) { // 建立小房子
    const houseGroup = new THREE.Group(); // 房子群組
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 }); // 牆面
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.65, flatShading: true }); // 屋頂
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.7 }); // 門板

    const wallW = 2.0; // 寬
    const wallH = 1.5; // 高
    const wallD = 1.8; // 深
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(wallW, wallH, wallD), wallMat); // 屋體
    wallMesh.position.set(0, wallH * 0.5, 0); // 位置
    wallMesh.castShadow = true; // 陰影
    wallMesh.receiveShadow = true; // 接收陰影
    houseGroup.add(wallMesh); // 加入群組

    const roofGeo = new THREE.CylinderGeometry(0.15, 1.55, 0.95, 4); // 屋頂
    roofGeo.rotateY(Math.PI * 0.25); // 對齊
    const roofMesh = new THREE.Mesh(roofGeo, roofMat); // 屋頂網格
    roofMesh.position.set(0, wallH + 0.45, 0); // 位置
    roofMesh.castShadow = true; // 陰影
    roofMesh.receiveShadow = true; // 接收陰影
    houseGroup.add(roofMesh); // 加入群組

    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.85, 0.1), doorMat); // 門
    doorMesh.position.set(0, 0.425, wallD * 0.5 + 0.03); // 位置
    doorMesh.castShadow = true; // 陰影
    houseGroup.add(doorMesh); // 加入群組

    const knobMesh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), roofMat); // 門把
    knobMesh.position.set(0.14, 0.425, wallD * 0.5 + 0.09); // 位置
    houseGroup.add(knobMesh); // 加入群組

    return houseGroup; // 回傳房子
  } // createHouse 結束

  createSwing() { // 建立鞦韆
    const swingGroup = new THREE.Group(); // 鞦韆群組
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a86ff, roughness: 0.5, metalness: 0.35 }); // 架子
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xffbe0b, roughness: 0.65 }); // 座椅
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }); // 繩索

    const postH = 2.25; // 立柱高
    const spanX = 2.1; // 跨距
    const postGeo = new THREE.CylinderGeometry(0.065, 0.075, postH, 10); // 立柱
    [-spanX * 0.5, spanX * 0.5].forEach((px, idx) => { // 左右立柱
      const post = new THREE.Mesh(postGeo, frameMat); // 立柱網格
      post.position.set(px, postH * 0.48, 0); // 位置
      post.rotation.z = idx === 0 ? -0.22 : 0.22; // 傾斜
      post.castShadow = true; // 陰影
      swingGroup.add(post); // 加入群組
    }); // 迴圈結束

    const topBarGeo = new THREE.CylinderGeometry(0.07, 0.07, spanX + 0.45, 12); // 橫樑
    topBarGeo.rotateZ(Math.PI / 2); // 橫向
    const topBar = new THREE.Mesh(topBarGeo, frameMat); // 橫樑網格
    topBar.position.set(0, postH * 0.94, 0); // 位置
    topBar.castShadow = true; // 陰影
    swingGroup.add(topBar); // 加入群組

    const swingPivot = new THREE.Group(); // 擺動樞紐
    swingPivot.position.set(0, postH * 0.94, 0); // 位置
    swingGroup.add(swingPivot); // 加入群組

    const ropeGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.45, 6); // 吊繩
    const seatGeo = new THREE.BoxGeometry(0.56, 0.08, 0.34); // 座椅

    [-0.45, 0.45].forEach((sx) => { // 兩組座椅
      [-0.14, 0.14].forEach((rz) => { // 左右繩
        const rope = new THREE.Mesh(ropeGeo, ropeMat); // 繩索網格
        rope.position.set(sx + rz, -0.725, 0); // 位置
        rope.castShadow = true; // 陰影
        swingPivot.add(rope); // 加入樞紐
      }); // 繩索迴圈結束

      const seat = new THREE.Mesh(seatGeo, seatMat); // 座椅網格
      seat.position.set(sx, -1.45, 0); // 位置
      seat.castShadow = true; // 陰影
      seat.receiveShadow = true; // 接收陰影
      swingPivot.add(seat); // 加入樞紐
    }); // 座椅迴圈結束

    this.animatedProps.push({ type: 'swing', pivot: swingPivot, phase: Math.random() * Math.PI * 2 }); // 註冊動畫
    return swingGroup; // 回傳鞦韆
  } // createSwing 結束

  createSeesaw() { // 建立蹺蹺板
    const seesawGroup = new THREE.Group(); // 蹺蹺板群組
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xef476f, roughness: 0.55 }); // 支點
    const plankMat = new THREE.MeshStandardMaterial({ color: 0xffbe0b, roughness: 0.65 }); // 木板
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x118ab2, roughness: 0.5 }); // 握把

    const pivotBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.68, 12), baseMat); // 支點座
    pivotBase.position.set(0, 0.34, 0); // 位置
    pivotBase.castShadow = true; // 陰影
    pivotBase.receiveShadow = true; // 接收陰影
    seesawGroup.add(pivotBase); // 加入群組

    const tiltGroup = new THREE.Group(); // 傾斜群組
    tiltGroup.position.set(0, 0.72, 0); // 位置
    tiltGroup.rotation.z = 0.16; // 傾斜角
    seesawGroup.add(tiltGroup); // 加入群組

    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.11, 0.32), plankMat); // 翹板
    plank.castShadow = true; // 陰影
    plank.receiveShadow = true; // 接收陰影
    tiltGroup.add(plank); // 加入群組

    const handleGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.38, 8); // 握把
    [-1.05, 1.05].forEach((hx) => { // 兩側握把
      const handle = new THREE.Mesh(handleGeo, handleMat); // 握把網格
      handle.position.set(hx, 0.22, 0); // 位置
      handle.castShadow = true; // 陰影
      tiltGroup.add(handle); // 加入群組
    }); // 迴圈結束

    return seesawGroup; // 回傳蹺蹺板
  } // createSeesaw 結束

  createShop(bodyColor = 0xfff3d6, awningColor = 0xff6b6b, signColor = 0x2ec4b6) { // 建立店家
    const shopGroup = new THREE.Group(); // 店家群組
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72 }); // 牆體
    const awningMat = new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.6 }); // 屋簷
    const signMat = new THREE.MeshStandardMaterial({ color: signColor, roughness: 0.5 }); // 招牌
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.7 }); // 門
    const windowMat = new THREE.MeshStandardMaterial({ color: 0xa8dadc, roughness: 0.25, metalness: 0.2 }); // 窗

    const w = 2.6; // 寬
    const h = 1.85; // 高
    const d = 2.1; // 深

    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat); // 店面
    bodyMesh.position.set(0, h * 0.5, 0); // 位置
    bodyMesh.castShadow = true; // 陰影
    bodyMesh.receiveShadow = true; // 接收陰影
    shopGroup.add(bodyMesh); // 加入群組

    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.35, d + 0.25), awningMat); // 屋簷
    roofMesh.position.set(0, h + 0.175, 0); // 位置
    roofMesh.castShadow = true; // 陰影
    shopGroup.add(roofMesh); // 加入群組

    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.42, 0.14), signMat); // 招牌
    signMesh.position.set(0, h - 0.15, d * 0.5 + 0.08); // 位置
    signMesh.castShadow = true; // 陰影
    shopGroup.add(signMesh); // 加入群組

    const awningMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.1, 0.75), awningMat); // 遮雨棚
    awningMesh.position.set(0, h - 0.58, d * 0.5 + 0.32); // 位置
    awningMesh.rotation.x = 0.22; // 傾斜
    awningMesh.castShadow = true; // 陰影
    shopGroup.add(awningMesh); // 加入群組

    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.05, 0.1), doorMat); // 門
    doorMesh.position.set(-0.55, 0.525, d * 0.5 + 0.03); // 位置
    doorMesh.castShadow = true; // 陰影
    shopGroup.add(doorMesh); // 加入群組

    const winMesh = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.1), windowMat); // 櫥窗
    winMesh.position.set(0.55, 0.68, d * 0.5 + 0.03); // 位置
    winMesh.castShadow = true; // 陰影
    shopGroup.add(winMesh); // 加入群組

    return shopGroup; // 回傳店家
  } // createShop 結束

  isNearBridgeCorridor(wx, wz, clearance = 2.4) { // 檢查座標是否靠近橋樑通道或出入口
    for (let i = 0; i < this.bridges.length; i++) { // 檢查所有橋樑
      const b = this.bridges[i]; // 橋樑資料
      const abx = b.pBx - b.pAx; // X 差
      const abz = b.pBz - b.pAz; // Z 差
      const lenSq = abx * abx + abz * abz; // 長度平方
      if (lenSq > 0.0001) { // 有效線段
        const t = Math.max(-0.22, Math.min(1.22, ((wx - b.pAx) * abx + (wz - b.pAz) * abz) / lenSq)); // 投影比例
        const projX = b.pAx + t * abx; // 投影 X
        const projZ = b.pAz + t * abz; // 投影 Z
        if (Math.hypot(wx - projX, wz - projZ) <= b.halfWidth + clearance) { // 靠近橋樑
          return true; // 回傳 true
        } // 判斷結束
      } // 有效判斷結束
    } // 迴圈結束
    return false; // 不在橋樑走廊
  } // isNearBridgeCorridor 結束

  initPropsOnPlatforms() { // 在各島嶼擺設物件並避開橋樑出入口
    const houseColors = [ // 房屋色票
      { wall: 0xfff1d0, roof: 0xe07a5f }, { wall: 0xe8f5e9, roof: 0x3d85c6 },
      { wall: 0xfce4ec, roof: 0x8e63ce }, { wall: 0xfff8e1, roof: 0x2e7d32 },
      { wall: 0xe3f2fd, roof: 0xef6c00 }, { wall: 0xf3e5f5, roof: 0x00897b }
    ]; // 色票結束

    this.platforms.forEach((p, idx) => { // 逐一擺設
      const deckY = p.height; // 島面高度
      const hc = houseColors[idx % houseColors.length]; // 房屋顏色

      if (p.isCenter) { // 中央主島
        const centerHouse = this.createHouse(0xfff5dc, 0xd95d39); // 中央主屋
        centerHouse.position.set(0, deckY, 0); // 中心位置
        p.group.add(centerHouse); // 加入島群組
        this.obstacles.push({ x: p.x, z: p.z, radius: 1.45 }); // 障礙物

        const centerCandidates = [ // 候選物件
          { lx: -7.4, lz: -6.8, create: () => this.createSwing(), radius: 1.25 }, // 鞦韆
          { lx: 7.4, lz: -6.8, create: () => this.createSeesaw(), radius: 1.2 }, // 蹺蹺板
          { lx: -7.5, lz: 6.8, create: () => this.createShop(0xfff3d6, 0xff6b6b, 0x2ec4b6), radius: 1.55 }, // 店家 1
          { lx: 7.5, lz: 6.8, create: () => this.createShop(0xe8f8f5, 0x3a86ff, 0xffbe0b), radius: 1.55 }, // 店家 2
          { lx: -7.6, lz: 0.0, create: () => this.createPolyTree(false, 1.05), radius: 0.7 }, // 綠樹
          { lx: 7.6, lz: 0.0, create: () => this.createPolyTree(true, 0.98), radius: 0.65 }, // 紫樹
          { lx: 0.0, lz: -7.6, create: () => this.createBench(), radius: 0.95 }, // 長椅
          { lx: 0.0, lz: 7.6, create: () => this.createStreetLamp(), radius: 0.45 }, // 路燈
          { lx: -5.2, lz: -7.8, create: () => this.createPolyTree(false, 0.9), radius: 0.65 }, // 綠樹
          { lx: 5.2, lz: 7.8, create: () => this.createPolyTree(true, 0.9), radius: 0.65 } // 紫樹
        ]; // 候選結束

        centerCandidates.forEach((cand) => { // 擺設不擋橋的物件
          const wx = p.x + cand.lx; // 世界 X
          const wz = p.z + cand.lz; // 世界 Z
          if (!this.isNearBridgeCorridor(wx, wz, 2.45)) { // 避開橋樑
            const obj = cand.create(); // 建立
            obj.position.set(cand.lx, deckY, cand.lz); // 位置
            p.group.add(obj); // 加入群組
            this.obstacles.push({ x: wx, z: wz, radius: cand.radius }); // 障礙物
          } // 判斷結束
        }); // 迴圈結束
      } else { // 周圍 5 座島嶼
        const outerCandidates = [ // 候選物件
          { lx: -2.9, lz: -2.7, create: () => this.createPolyTree(idx % 2 === 0, 0.85), radius: 0.6 }, // 樹
          { lx: 2.7, lz: -2.7, create: () => this.createBench(), radius: 0.9 }, // 長椅
          { lx: -2.9, lz: 2.7, create: () => this.createStreetLamp(), radius: 0.45 }, // 路燈
          { lx: 2.7, lz: 2.6, create: () => this.createHouse(hc.wall, hc.roof), radius: 1.25 } // 小屋
        ]; // 候選結束

        outerCandidates.forEach((cand) => { // 擺設不擋橋的物件
          const wx = p.x + cand.lx; // 世界 X
          const wz = p.z + cand.lz; // 世界 Z
          if (!this.isNearBridgeCorridor(wx, wz, 2.25)) { // 避開橋樑
            const obj = cand.create(); // 建立
            obj.position.set(cand.lx, deckY, cand.lz); // 位置
            p.group.add(obj); // 加入群組
            this.obstacles.push({ x: wx, z: wz, radius: cand.radius }); // 障礙物
          } // 判斷結束
        }); // 迴圈結束
      } // 分支結束
    }); // 平台迴圈結束
  } // initPropsOnPlatforms 結束

  updateAnimatedProps(elapsed) { // 更新鞦韆擺動
    this.animatedProps.forEach((item) => { // 逐一更新
      if (item.type === 'swing' && item.pivot) { // 鞦韆
        item.pivot.rotation.x = Math.sin(elapsed * 2.1 + item.phase) * 0.24; // 擺動角度
      } // 判斷結束
    }); // 迴圈結束
  } // updateAnimatedProps 結束

  initStampStations() { // 在 5 座周圍島嶼建立 5 個集章點與數學選擇題（對應 0/5 進度）
    const mathQuestions = [ // 5 題數學選擇題
      { title: '第 1 島・加法挑戰', question: '18 + 27 等於多少？', options: ['43', '45', '47', '35'], correctIndex: 1 }, // 第 1 題
      { title: '第 2 島・減法挑戰', question: '64 - 19 等於多少？', options: ['45', '55', '43', '46'], correctIndex: 0 }, // 第 2 題
      { title: '第 3 島・乘法挑戰', question: '7 × 8 等於多少？', options: ['48', '54', '56', '63'], correctIndex: 2 }, // 第 3 題
      { title: '第 4 島・除法挑戰', question: '72 ÷ 9 等於多少？', options: ['7', '8', '9', '6'], correctIndex: 1 }, // 第 4 題
      { title: '第 5 島・綜合算式挑戰', question: '(12 + 8) × 3 等於多少？', options: ['36', '44', '50', '60'], correctIndex: 3 } // 第 5 題
    ]; // 題庫結束

    const hollowMat = new THREE.MeshBasicMaterial({ color: 0xff7b00, side: THREE.DoubleSide }); // 空心橘色材質
    const filledMat = new THREE.MeshBasicMaterial({ color: 0xff7b00, side: THREE.DoubleSide }); // 實心橘色材質

    const outerRadius = 1.15; // 外半徑
    const innerRadius = 0.86; // 內半徑
    const hollowGeo = new THREE.RingGeometry(innerRadius, outerRadius, 32); // 空心圓環
    hollowGeo.rotateX(-Math.PI / 2); // 水平貼合地面

    const filledGeo = new THREE.CircleGeometry(outerRadius, 32); // 實心圓形
    filledGeo.rotateX(-Math.PI / 2); // 水平貼合地面

    for (let i = 1; i < this.platforms.length; i++) { // 針對 5 座周圍島嶼建立集章點（1～5）
      const p = this.platforms[i]; // 周圍島嶼
      const qData = mathQuestions[i - 1]; // 對應題目

      const ringMesh = new THREE.Mesh(hollowGeo, hollowMat); // 初始空心橘色圓圈
      ringMesh.position.set(p.x, p.topY + 0.03, p.z); // 島嶼中心位置
      this.scene.add(ringMesh); // 加入場景

      this.stampStations.push({ // 儲存集章點
        id: i, // 編號 1～5
        platformName: p.name, // 島嶼名稱
        x: p.x, // X
        y: p.topY, // Y
        z: p.z, // Z
        triggerRadius: 1.85, // 觸發半徑
        completed: false, // 是否完成
        ringMesh, // 3D 網格
        hollowGeo, // 空心幾何體
        filledGeo, // 實心幾何體
        hollowMat, // 空心材質
        filledMat, // 實心材質
        title: qData.title, // 標題
        question: qData.question, // 題目
        options: qData.options, // 選項
        correctIndex: qData.correctIndex // 正確索引
      }); // 存入陣列
    } // 迴圈結束
  } // initStampStations 結束

  markStampCompleted(stampId) { // 答對後將集章點改為實心橘色圓圈
    const station = this.stampStations.find((s) => s.id === stampId); // 尋找集章點
    if (!station) return; // 找不到則返回
    station.completed = true; // 標記完成
    station.ringMesh.geometry = station.filledGeo; // 切換為實心圓形
    station.ringMesh.material = station.filledMat; // 套用實心材質
    this.activeStampId = null; // 清除作答狀態
  } // markStampCompleted 結束

  closeStampQuestionModal() { // 關閉考題面板
    this.activeStampId = null; // 清除作答狀態
  } // closeStampQuestionModal 結束

  initNavigationGraph() { // 建立路徑節點與連線
    const yWalk = this.platforms[0].topY; // 行走高度
    this.waypoints = []; // 清空節點
    this.waypointGraph.clear(); // 清空連線

    this.platforms.forEach((p) => { // 各島中心節點
      this.waypoints.push(new THREE.Vector3(p.x, yWalk, p.z)); // 加入節點
    }); // 迴圈結束

    for (let i = 0; i < this.waypoints.length; i++) { // 初始化鄰居陣列
      this.waypointGraph.set(i, []); // 空陣列
    } // 迴圈結束

    for (let i = 1; i < this.waypoints.length; i++) { // 中央與五島雙向連線
      this.waypointGraph.get(0).push(i); // 中央到第 i 島
      this.waypointGraph.get(i).push(0); // 第 i 島到中央
    } // 迴圈結束
  } // initNavigationGraph 結束

  attachReferenceCharacterHead(parentGroup, headY, style) { // 建立 Q 版頭部、瀏海、髮長與帽子
    const headGroup = new THREE.Group(); // 頭部群組
    headGroup.position.set(0, headY, 0); // 高度

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe0c2, roughness: 0.6 }); // 膚色
    const hairMat = new THREE.MeshStandardMaterial({ color: style.hairColor, roughness: 0.72, flatShading: true }); // 髮色
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2c2530, roughness: 0.3 }); // 眼色

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), skinMat); // 頭部
    headMesh.scale.set(1.08, 0.98, 1.02); // 比例
    headMesh.castShadow = true; // 陰影
    headGroup.add(headMesh); // 加入群組

    const eyeGeo = new THREE.SphereGeometry(0.032, 10, 8); // 眼睛
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat); // 左眼
    leftEye.position.set(-0.085, -0.01, 0.225); // 位置
    headGroup.add(leftEye); // 加入群組

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat); // 右眼
    rightEye.position.set(0.085, -0.01, 0.225); // 位置
    headGroup.add(rightEye); // 加入群組

    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.255, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat); // 髮冠
    hairCrown.position.set(0, 0.02, -0.01); // 位置
    hairCrown.castShadow = true; // 陰影
    headGroup.add(hairCrown); // 加入群組

    const bangOffsets = [ // 瀏海塊
      { x: -0.14, y: 0.09, z: 0.19, sx: 0.11, sy: 0.12, sz: 0.09, ry: 0.2 }, // 左前
      { x: -0.04, y: 0.11, z: 0.21, sx: 0.12, sy: 0.13, sz: 0.09, ry: -0.15 }, // 中左
      { x: 0.06, y: 0.11, z: 0.21, sx: 0.12, sy: 0.13, sz: 0.09, ry: 0.15 }, // 中右
      { x: 0.15, y: 0.09, z: 0.18, sx: 0.11, sy: 0.12, sz: 0.09, ry: -0.2 } // 右前
    ]; // 瀏海結束

    bangOffsets.forEach((b) => { // 建立瀏海
      const bangMesh = new THREE.Mesh(new THREE.BoxGeometry(b.sx, b.sy, b.sz), hairMat); // 瀏海塊
      bangMesh.position.set(b.x, b.y, b.z); // 位置
      bangMesh.rotation.set(-0.22, b.ry, 0); // 角度
      bangMesh.castShadow = true; // 陰影
      headGroup.add(bangMesh); // 加入群組
    }); // 迴圈結束

    let strandLen = 0.12; // 短髮長度
    if (style.hairLength === 'medium') strandLen = 0.24; // 中長髮
    else if (style.hairLength === 'long') strandLen = 0.38; // 長髮

    const sideStrandGeo = new THREE.CylinderGeometry(0.045, 0.03, strandLen, 8); // 側髮
    const leftHair = new THREE.Mesh(sideStrandGeo, hairMat); // 左側髮
    leftHair.position.set(-0.23, 0.04 - strandLen * 0.35, 0.02); // 位置
    leftHair.rotation.z = 0.12; // 角度
    leftHair.castShadow = true; // 陰影
    headGroup.add(leftHair); // 加入群組

    const rightHair = new THREE.Mesh(sideStrandGeo, hairMat); // 右側髮
    rightHair.position.set(0.23, 0.04 - strandLen * 0.35, 0.02); // 位置
    rightHair.rotation.z = -0.12; // 角度
    rightHair.castShadow = true; // 陰影
    headGroup.add(rightHair); // 加入群組

    const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.36, strandLen * 1.05, 0.12), hairMat); // 後髮
    backHair.position.set(0, 0.05 - strandLen * 0.35, -0.19); // 位置
    backHair.castShadow = true; // 陰影
    headGroup.add(backHair); // 加入群組

    if (style.hasHat) { // 帽子
      const hatMat = new THREE.MeshStandardMaterial({ color: style.hatColor, roughness: 0.55, flatShading: true }); // 帽色
      const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 16), hatMat); // 帽冠
      hatCrown.position.set(0, 0.22, -0.01); // 位置
      hatCrown.rotation.x = -0.08; // 傾斜
      hatCrown.castShadow = true; // 陰影
      headGroup.add(hatCrown); // 加入群組

      const brimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.035, 18), hatMat); // 帽簷
      brimMesh.position.set(0, 0.16, -0.01); // 位置
      brimMesh.rotation.x = -0.08; // 傾斜
      brimMesh.castShadow = true; // 陰影
      headGroup.add(brimMesh); // 加入群組
    } // 帽子結束

    parentGroup.add(headGroup); // 加入父群組
    return headGroup; // 回傳頭部群組
  } // attachReferenceCharacterHead 結束

  createWalker(style, isPlayer = false) { // 建立走路角色
    const walkerGroup = new THREE.Group(); // 角色群組
    const legMat = new THREE.MeshStandardMaterial({ color: style.pantsColor, roughness: 0.7 }); // 褲色
    const torsoMat = new THREE.MeshStandardMaterial({ color: style.shirtColor, roughness: 0.6 }); // 衣色

    const leftLegPivot = new THREE.Group(); // 左腿樞紐
    leftLegPivot.position.set(-0.11, 0.52, 0); // 位置
    const legGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.52, 10); // 腿幾何體
    const leftLegMesh = new THREE.Mesh(legGeo, legMat); // 左腿
    leftLegMesh.position.y = -0.26; // 向下延伸
    leftLegMesh.castShadow = true; // 陰影
    leftLegPivot.add(leftLegMesh); // 加入樞紐
    walkerGroup.add(leftLegPivot); // 加入群組

    const rightLegPivot = new THREE.Group(); // 右腿樞紐
    rightLegPivot.position.set(0.11, 0.52, 0); // 位置
    const rightLegMesh = new THREE.Mesh(legGeo, legMat); // 右腿
    rightLegMesh.position.y = -0.26; // 向下延伸
    rightLegMesh.castShadow = true; // 陰影
    rightLegPivot.add(rightLegMesh); // 加入樞紐
    walkerGroup.add(rightLegPivot); // 加入群組

    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.24), torsoMat); // 軀幹
    torsoMesh.position.y = 0.76; // 位置
    torsoMesh.castShadow = true; // 陰影
    walkerGroup.add(torsoMesh); // 加入群組

    const headGroup = this.attachReferenceCharacterHead(walkerGroup, 1.22, style); // 頭部

    if (isPlayer) { // 玩家腳下指示環
      const ringMesh = new THREE.Mesh( // 光環
        new THREE.CylinderGeometry(0.45, 0.45, 0.03, 20), // 幾何體
        new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffb703, emissiveIntensity: 0.6, roughness: 0.3 }) // 材質
      ); // 光環結束
      ringMesh.position.y = 0.02; // 貼近地面
      walkerGroup.add(ringMesh); // 加入群組
    } // 判斷結束

    return { group: walkerGroup, type: 'walker', radius: 0.4, leftLegPivot, rightLegPivot, headGroup, style, phase: Math.random() * Math.PI * 2 }; // 回傳
  } // createWalker 結束

  createCyclist(style) { // 建立騎腳踏車 NPC
    const cyclistGroup = new THREE.Group(); // 單車群組
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xef476f, roughness: 0.4, metalness: 0.5 }); // 車架
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x212529, roughness: 0.85 }); // 輪胎
    const jerseyMat = new THREE.MeshStandardMaterial({ color: style.shirtColor, roughness: 0.6 }); // 車衣
    const pantsMat = new THREE.MeshStandardMaterial({ color: style.pantsColor, roughness: 0.7 }); // 褲色

    const wheelRadius = 0.34; // 輪徑
    const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.09, 14); // 車輪
    wheelGeo.rotateZ(Math.PI / 2); // 轉向

    const frontWheel = new THREE.Mesh(wheelGeo, tireMat); // 前輪
    frontWheel.position.set(0, wheelRadius, 0.55); // 位置
    frontWheel.castShadow = true; // 陰影
    cyclistGroup.add(frontWheel); // 加入群組

    const rearWheel = new THREE.Mesh(wheelGeo, tireMat); // 後輪
    rearWheel.position.set(0, wheelRadius, -0.55); // 位置
    rearWheel.castShadow = true; // 陰影
    cyclistGroup.add(rearWheel); // 加入群組

    const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 1.05), frameMat); // 車身
    frameMesh.position.set(0, 0.56, 0); // 位置
    frameMesh.castShadow = true; // 陰影
    cyclistGroup.add(frameMesh); // 加入群組

    const stemMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 8), frameMat); // 龍頭管
    stemMesh.position.set(0, 0.68, 0.45); // 位置
    stemMesh.rotation.x = -0.25; // 傾斜
    cyclistGroup.add(stemMesh); // 加入群組

    const handleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.06), tireMat); // 手把
    handleMesh.position.set(0, 0.92, 0.48); // 位置
    handleMesh.castShadow = true; // 陰影
    cyclistGroup.add(handleMesh); // 加入群組

    const riderLegGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.38, 8); // 腿部
    const leftRiderLeg = new THREE.Mesh(riderLegGeo, pantsMat); // 左腿
    leftRiderLeg.position.set(-0.11, 0.64, 0.06); // 位置
    leftRiderLeg.rotation.x = 0.55; // 角度
    leftRiderLeg.castShadow = true; // 陰影
    cyclistGroup.add(leftRiderLeg); // 加入群組

    const rightRiderLeg = new THREE.Mesh(riderLegGeo, pantsMat); // 右腿
    rightRiderLeg.position.set(0.11, 0.64, -0.04); // 位置
    rightRiderLeg.rotation.x = -0.35; // 角度
    rightRiderLeg.castShadow = true; // 陰影
    cyclistGroup.add(rightRiderLeg); // 加入群組

    const riderTorso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.24), jerseyMat); // 軀幹
    riderTorso.position.set(0, 0.98, -0.05); // 位置
    riderTorso.rotation.x = 0.2; // 傾斜
    riderTorso.castShadow = true; // 陰影
    cyclistGroup.add(riderTorso); // 加入群組

    const headGroup = this.attachReferenceCharacterHead(cyclistGroup, 1.38, style); // 頭部

    return { group: cyclistGroup, type: 'cyclist', radius: 0.52, frontWheel, rearWheel, headGroup, style, wheelRadius, phase: Math.random() * Math.PI * 2 }; // 回傳
  } // createCyclist 結束

  initAgents() { // 建立多位 NPC 行人與騎腳踏車路人
    const agentConfigs = [ // NPC 設定
      { type: 'walker', name: '玩家2', speed: 2.1, startIndex: 0 }, // 行人 1
      { type: 'walker', name: '玩家3', speed: 1.9, startIndex: 1 }, // 行人 2
      { type: 'walker', name: '玩家4', speed: 2.3, startIndex: 2 }, // 行人 3
      { type: 'walker', name: '玩家5', speed: 2.0, startIndex: 3 }, // 行人 4
      { type: 'walker', name: '玩家6', speed: 2.2, startIndex: 4 }, // 行人 5
      { type: 'walker', name: '玩家7', speed: 2.4, startIndex: 5 }, // 行人 6
      { type: 'cyclist', name: '玩家8', speed: 4.3, startIndex: 1 }, // 單車 1
      { type: 'cyclist', name: '玩家9', speed: 4.6, startIndex: 2 }, // 單車 2
      { type: 'cyclist', name: '玩家10', speed: 4.8, startIndex: 4 }, // 單車 3
      { type: 'cyclist', name: '玩家11', speed: 4.4, startIndex: 5 } // 單車 4
    ]; // 設定結束

    agentConfigs.forEach((cfg) => { // 逐一建立
      const randomStyle = this.generateRandomCharacterStyle(); // 隨機外觀
      const agent = cfg.type === 'cyclist' ? this.createCyclist(randomStyle) : this.createWalker(randomStyle, false); // 建立模型
      agent.displayName = cfg.name; // 設定顯示暱稱

      const startPos = this.waypoints[cfg.startIndex].clone(); // 起點
      agent.group.position.copy(startPos); // 設定位置

      const neighbors = this.waypointGraph.get(cfg.startIndex) || []; // 相鄰節點
      const nextIndex = neighbors.length > 0 ? neighbors[Math.floor(Math.random() * neighbors.length)] : (cfg.startIndex + 1) % this.waypoints.length; // 下一點

      agent.currentIndex = cfg.startIndex; // 目前節點
      agent.targetIndex = nextIndex; // 目標節點
      agent.speed = cfg.speed; // 速度

      this.orientAgentTowards(agent, this.waypoints[agent.targetIndex]); // 朝向目標
      this.scene.add(agent.group); // 加入場景
      this.animatedAgents.push(agent); // 加入清單
    }); // 迴圈結束
  } // initAgents 結束

  orientObjectTowards(objGroup, targetX, targetZ) { // 轉向目標點
    const dx = targetX - objGroup.position.x; // X 差
    const dz = targetZ - objGroup.position.z; // Z 差
    if (dx * dx + dz * dz > 0.0001) { // 有效距離
      objGroup.rotation.y = Math.atan2(dx, dz); // 設定 Y 軸旋轉
    } // 判斷結束
  } // orientObjectTowards 結束

  orientAgentTowards(agent, targetPos) { // NPC 轉向
    this.orientObjectTowards(agent.group, targetPos.x, targetPos.z); // 呼叫轉向
  } // orientAgentTowards 結束

  isWalkableSurface(x, z, margin = 0.25) { // 判斷是否位於平台或橋樑上
    for (let i = 0; i < this.platforms.length; i++) { // 檢查平台
      const p = this.platforms[i]; // 平台
      const half = p.size * 0.5 - margin; // 半邊長
      if (Math.abs(x - p.x) <= half && Math.abs(z - p.z) <= half) { // 在平台內
        return { walkable: true, y: p.topY }; // 可走
      } // 判斷結束
    } // 迴圈結束

    for (let i = 0; i < this.bridges.length; i++) { // 檢查橋樑
      const b = this.bridges[i]; // 橋樑
      const abx = b.pBx - b.pAx; // X 差
      const abz = b.pBz - b.pAz; // Z 差
      const lenSq = abx * abx + abz * abz; // 長度平方
      if (lenSq > 0.0001) { // 有效線段
        const t = ((x - b.pAx) * abx + (z - b.pAz) * abz) / lenSq; // 投影比例
        if (t >= -0.05 && t <= 1.05) { // 在橋長內
          const projX = b.pAx + t * abx; // 投影 X
          const projZ = b.pAz + t * abz; // 投影 Z
          if (Math.hypot(x - projX, z - projZ) <= b.halfWidth) { // 在橋寬內
            return { walkable: true, y: b.y }; // 可走
          } // 判斷結束
        } // 判斷結束
      } // 判斷結束
    } // 迴圈結束

    return { walkable: false, y: this.platforms[0].topY }; // 不可走（水面）
  } // isWalkableSurface 結束

  resolveCollisions(pos, radius, ignoreAgent = null) { // 處理障礙物與角色碰撞推開
    this.obstacles.forEach((obs) => { // 障礙物
      const dx = pos.x - obs.x; // X 差
      const dz = pos.z - obs.z; // Z 差
      const distSq = dx * dx + dz * dz; // 距離平方
      const minDist = radius + obs.radius; // 最小距離
      if (distSq < minDist * minDist) { // 重疊
        const dist = Math.sqrt(distSq) || 0.001; // 距離
        const overlap = minDist - dist; // 穿透量
        pos.x += (dx / dist) * overlap; // 推開 X
        pos.z += (dz / dist) * overlap; // 推開 Z
      } // 判斷結束
    }); // 迴圈結束

    this.animatedAgents.forEach((agent) => { // NPC 碰撞
      if (agent === ignoreAgent) return; // 略過自己
      const dx = pos.x - agent.group.position.x; // X 差
      const dz = pos.z - agent.group.position.z; // Z 差
      const distSq = dx * dx + dz * dz; // 距離平方
      const minDist = radius + (agent.radius || 0.45); // 最小距離
      if (distSq < minDist * minDist) { // 重疊
        const dist = Math.sqrt(distSq) || 0.001; // 距離
        const overlap = minDist - dist; // 穿透量
        pos.x += (dx / dist) * overlap; // 推開 X
        pos.z += (dz / dist) * overlap; // 推開 Z
      } // 判斷結束
    }); // 迴圈結束

    if (this.player && this.player.group && ignoreAgent !== 'player') { // 與玩家碰撞
      const dx = pos.x - this.player.group.position.x; // X 差
      const dz = pos.z - this.player.group.position.z; // Z 差
      const distSq = dx * dx + dz * dz; // 距離平方
      const minDist = radius + this.player.radius; // 最小距離
      if (distSq < minDist * minDist) { // 重疊
        const dist = Math.sqrt(distSq) || 0.001; // 距離
        const overlap = minDist - dist; // 穿透量
        pos.x += (dx / dist) * overlap; // 推開 X
        pos.z += (dz / dist) * overlap; // 推開 Z
      } // 判斷結束
    } // 判斷結束
  } // resolveCollisions 結束

  setMoveTargetFromScreen(clientX, clientY) { // 依滑鼠點擊螢幕座標設定地面目標點
    if (!this.isGameStarted || !this.player || !this.camera) return; // 未開始不移動

    const rect = this.renderer.domElement.getBoundingClientRect(); // 畫布邊界
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1; // NDC X
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1; // NDC Y

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera); // 發射射線
    const walkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.platforms[0].topY); // 行走平面
    const hitPoint = new THREE.Vector3(); // 交點

    if (this.raycaster.ray.intersectPlane(walkPlane, hitPoint)) { // 相交
      const check = this.isWalkableSurface(hitPoint.x, hitPoint.z, 0.25); // 檢查可走性
      if (check.walkable) { // 可走
        this.playerTargetPos = new THREE.Vector3(hitPoint.x, check.y, hitPoint.z); // 設定目標點
      } // 判斷結束
    } // 判斷結束
  } // setMoveTargetFromScreen 結束

  tryMovePlayerByDelta(moveX, moveZ, lookTargetX, lookTargetZ) { // 嘗試移動玩家
    const p = this.player; // 玩家
    const pos = p.group.position; // 目前座標
    const nextX = pos.x + moveX; // 新 X
    const nextZ = pos.z + moveZ; // 新 Z

    this.orientObjectTowards(p.group, lookTargetX, lookTargetZ); // 轉向

    const surfaceCheck = this.isWalkableSurface(nextX, nextZ, 0.22); // 檢查水面
    if (!surfaceCheck.walkable) { // 不可走
      this.playerTargetPos = null; // 清除目標
      return false; // 未移動
    } // 判斷結束

    const candidatePos = new THREE.Vector3(nextX, surfaceCheck.y, nextZ); // 候選位置
    this.resolveCollisions(candidatePos, p.radius, 'player'); // 碰撞修正
    const afterCheck = this.isWalkableSurface(candidatePos.x, candidatePos.z, 0.2); // 再次檢查水面
    if (!afterCheck.walkable) { // 推入水面
      this.playerTargetPos = null; // 清除目標
      return false; // 未移動
    } // 判斷結束

    const actualMoved = Math.hypot(candidatePos.x - pos.x, candidatePos.z - pos.z); // 實際位移
    pos.x = candidatePos.x; // 更新 X
    pos.z = candidatePos.z; // 更新 Z
    pos.y = afterCheck.y; // 更新 Y
    return actualMoved > 0.0005; // 回傳是否有移動
  } // tryMovePlayerByDelta 結束

  checkStampStationProximity() { // 檢查玩家是否靠近未完成集章點
    if (!this.isGameStarted || !this.player || !this.player.group) return; // 未開始不檢查
    if (this.activeStampId !== null) return; // 作答中不重複觸發

    const px = this.player.group.position.x; // 玩家 X
    const pz = this.player.group.position.z; // 玩家 Z

    let nearAnyUncompleted = false; // 是否靠近未完成點
    for (let i = 0; i < this.stampStations.length; i++) { // 檢查 5 個集章點
      const st = this.stampStations[i]; // 集章點
      if (st.completed) continue; // 已完成略過
      if (Math.hypot(px - st.x, pz - st.z) <= st.triggerRadius) { // 進入感應範圍
        nearAnyUncompleted = true; // 標記靠近
        if (this.lastTriggeredStampId !== st.id) { // 避免重複彈出
          this.lastTriggeredStampId = st.id; // 記錄觸發 ID
          this.activeStampId = st.id; // 目前作答 ID
          this.playerTargetPos = null; // 停止點擊移動
          this.keyMoveInput = { x: 0, z: 0 }; // 停止方向鍵移動
          if (typeof this.onOpenStampQuestion === 'function') { // 開啟考題
            this.onOpenStampQuestion(st); // 傳入題目
          } // 判斷結束
        } // 判斷結束
        break; // 一次一題
      } // 判斷結束
    } // 迴圈結束

    if (!nearAnyUncompleted) { // 離開範圍後重設
      this.lastTriggeredStampId = null; // 重設記錄
    } // 判斷結束
  } // checkStampStationProximity 結束

  updatePlayerAndPet(delta) { // 更新玩家與跟隨寵物
    if (!this.isGameStarted || !this.player || !this.player.group) return; // 未開始不更新

    const p = this.player; // 玩家
    const pos = p.group.position; // 座標
    let movedThisFrame = false; // 本影格是否移動

    const canMove = this.activeStampId === null; // 可否移動
    const hasKeyInput = canMove && (Math.abs(this.keyMoveInput.x) > 0.01 || Math.abs(this.keyMoveInput.z) > 0.01); // 方向鍵輸入

    if (hasKeyInput) { // 方向鍵移動
      const forwardX = -Math.sin(this.azimuth); // 前方 X
      const forwardZ = -Math.cos(this.azimuth); // 前方 Z
      const rightX = Math.cos(this.azimuth); // 右方 X
      const rightZ = -Math.sin(this.azimuth); // 右方 Z

      let dirX = rightX * this.keyMoveInput.x + forwardX * this.keyMoveInput.z; // 方向 X
      let dirZ = rightZ * this.keyMoveInput.x + forwardZ * this.keyMoveInput.z; // 方向 Z
      const dirLen = Math.hypot(dirX, dirZ); // 長度
      if (dirLen > 0.0001) { // 正規化
        dirX /= dirLen; // 單位 X
        dirZ /= dirLen; // 單位 Z
        const stepDist = p.speed * delta; // 步長
        movedThisFrame = this.tryMovePlayerByDelta(dirX * stepDist, dirZ * stepDist, pos.x + dirX, pos.z + dirZ); // 移動
      } // 判斷結束
    } else if (canMove && this.playerTargetPos) { // 滑鼠點擊移動
      const toTarget = new THREE.Vector3(this.playerTargetPos.x - pos.x, 0, this.playerTargetPos.z - pos.z); // 目標向量
      const dist = toTarget.length(); // 距離
      const stepDist = p.speed * delta; // 步長

      if (dist <= 0.12) { // 抵達
        this.playerTargetPos = null; // 清除目標
      } else { // 前進
        toTarget.normalize().multiplyScalar(Math.min(stepDist, dist)); // 步長向量
        movedThisFrame = this.tryMovePlayerByDelta(toTarget.x, toTarget.z, this.playerTargetPos.x, this.playerTargetPos.z); // 移動
      } // 判斷結束
    } // 分支結束

    this.playerMovingState = movedThisFrame; // 更新移動狀態文字依據
    this.resolveCollisions(pos, p.radius, 'player'); // 碰撞處理
    const currentSurface = this.isWalkableSurface(pos.x, pos.z, 0.15); // 表面高度
    pos.y = currentSurface.y; // 同步 Y

    this.checkStampStationProximity(); // 檢查集章點

    if (movedThisFrame) { // 走路動畫
      p.phase += delta * p.speed * 4.5; // 相位
      const swing = Math.sin(p.phase) * 0.65; // 擺腿角度
      p.leftLegPivot.rotation.x = swing; // 左腿
      p.rightLegPivot.rotation.x = -swing; // 右腿
    } else { // 站立回正
      p.leftLegPivot.rotation.x = 0; // 左腿回正
      p.rightLegPivot.rotation.x = 0; // 右腿回正
    } // 動畫結束

    if (p.petGroup) { // 跟隨寵物
      const playerYaw = p.group.rotation.y; // 玩家朝向
      const rightVecX = Math.cos(playerYaw); // 右向量 X
      const rightVecZ = -Math.sin(playerYaw); // 右向量 Z
      const backVecX = -Math.sin(playerYaw); // 後向量 X
      const backVecZ = -Math.cos(playerYaw); // 後向量 Z

      const desiredPetX = pos.x + rightVecX * (p.petSideSign * 0.78) + backVecX * 0.25; // 期望 X
      const desiredPetZ = pos.z + rightVecZ * (p.petSideSign * 0.78) + backVecZ * 0.25; // 期望 Z

      const petPos = p.petGroup.position; // 寵物位置
      const petVecX = desiredPetX - petPos.x; // X 差
      const petVecZ = desiredPetZ - petPos.z; // Z 差
      const petDist = Math.hypot(petVecX, petVecZ); // 距離

      if (petDist > 0.03) { // 靠近跟隨
        const petStep = Math.min(petDist, (p.speed + 2.2) * delta); // 步長
        petPos.x += (petVecX / petDist) * petStep; // 更新 X
        petPos.z += (petVecZ / petDist) * petStep; // 更新 Z
        p.petPhase += delta * 11; // 蹦跳相位
        petPos.y = pos.y + Math.abs(Math.sin(p.petPhase)) * 0.05; // 蹦跳高度
      } else { // 對齊
        petPos.x = desiredPetX; // 對齊 X
        petPos.z = desiredPetZ; // 對齊 Z
        petPos.y = pos.y; // 對齊 Y
      } // 判斷結束

      p.petGroup.rotation.y = playerYaw; // 與玩家同向

      if (p.petEarLeft && p.petEarRight) { // 耳朵晃動
        const earWiggle = Math.sin(this.clock.elapsedTime * 5 + p.petPhase) * 0.14; // 晃動幅度
        p.petEarLeft.rotation.z = 0.22 + earWiggle; // 左耳
        p.petEarRight.rotation.z = -0.22 - earWiggle; // 右耳
      } // 耳朵動畫結束
    } // 寵物更新結束
  } // updatePlayerAndPet 結束

  updateAgents(delta) { // 更新 NPC 行人與單車路人
    this.animatedAgents.forEach((agent) => { // 逐一更新
      const targetPos = this.waypoints[agent.targetIndex]; // 目標點
      const currentPos = agent.group.position; // 目前位置
      const toTarget = new THREE.Vector3().subVectors(targetPos, currentPos); // 向量
      const dist = toTarget.length(); // 距離
      const stepDist = agent.speed * delta; // 步長

      if (dist <= stepDist || dist < 0.05) { // 抵達目標點
        currentPos.copy(targetPos); // 對齊
        agent.currentIndex = agent.targetIndex; // 更新節點

        const neighbors = this.waypointGraph.get(agent.currentIndex) || []; // 相鄰點
        const candidates = neighbors.length > 1 ? neighbors.filter((idx) => idx !== agent.targetIndex) : neighbors; // 候選點
        const pool = candidates.length > 0 ? candidates : neighbors; // 抽樣池

        agent.targetIndex = pool.length > 0 // 挑選下一點
          ? pool[Math.floor(Math.random() * pool.length)] // 隨機下一點
          : (agent.currentIndex + 1) % this.waypoints.length; // 循環下一點

        this.orientAgentTowards(agent, this.waypoints[agent.targetIndex]); // 轉向
      } else { // 前進中
        toTarget.normalize().multiplyScalar(stepDist); // 步長向量
        currentPos.add(toTarget); // 移動
        this.orientAgentTowards(agent, targetPos); // 朝向目標

        if (agent.type === 'walker') { // 行人步態
          agent.phase += delta * agent.speed * 4.2; // 相位
          const swing = Math.sin(agent.phase) * 0.65; // 擺腿
          agent.leftLegPivot.rotation.x = swing; // 左腿
          agent.rightLegPivot.rotation.x = -swing; // 右腿
        } else if (agent.type === 'cyclist') { // 單車輪轉
          const wheelAngleDelta = stepDist / agent.wheelRadius; // 轉動弧度
          agent.frontWheel.rotation.x += wheelAngleDelta; // 前輪
          agent.rearWheel.rotation.x += wheelAngleDelta; // 後輪
        } // 分支結束
      } // 判斷結束
    }); // 迴圈結束
  } // updateAgents 結束

  updatePlatformsFloat(elapsed) { // 平台水面微幅浮動
    this.platforms.forEach((p) => { // 逐一更新
      p.group.position.y = 0.15 + Math.sin(elapsed * 1.4 + p.phase) * 0.05; // 上下起伏
    }); // 迴圈結束
  } // updatePlatformsFloat 結束

  setFovFromMouseY(mouseY, viewportHeight) { // 依滑鼠 Y 調整視角（50°～20°）
    const h = Math.max(1, viewportHeight || this.height); // 視窗高
    const clampedY = Math.max(0, Math.min(h, mouseY)); // 限制範圍
    this.targetFov = 50 - (clampedY / h) * (50 - 20); // 計算 FOV
    if (this.camera) { // 更新攝影機
      this.camera.fov = this.targetFov; // 設定 FOV
      this.camera.updateProjectionMatrix(); // 更新投影矩陣
    } // 判斷結束
  } // setFovFromMouseY 結束

  adjustViewSizeByWheel(deltaY) { // 滾輪縮放 viewSize
    this.viewSize = Math.max(this.minViewSize, Math.min(this.maxViewSize, this.viewSize + deltaY * 0.015)); // 限制範圍
    this.updateCameraTransform(); // 更新攝影機
  } // adjustViewSizeByWheel 結束

  beginLeftDrag(x, y) { // 開始左鍵拖曳
    this.isLeftDragging = true; // 標記按住
    this.dragMovedDistance = 0; // 重設位移
    this.lastMouseX = x; // 記錄 X
    this.lastMouseY = y; // 記錄 Y
  } // beginLeftDrag 結束

  dragCamera(x, y) { // 拖曳旋轉攝影機
    if (!this.isLeftDragging) return; // 未按住返回
    const dx = x - this.lastMouseX; // X 差
    const dy = y - this.lastMouseY; // Y 差
    this.dragMovedDistance += Math.hypot(dx, dy); // 累加位移
    this.lastMouseX = x; // 更新 X
    this.lastMouseY = y; // 更新 Y

    const rotateSpeed = 0.007; // 旋轉靈敏度
    this.azimuth -= dx * rotateSpeed; // 方位角
    this.elevation = Math.max(this.minElevation, Math.min(this.maxElevation, this.elevation + dy * rotateSpeed)); // 俯仰角
    this.updateCameraTransform(); // 更新攝影機
  } // dragCamera 結束

  endLeftDrag(x, y) { // 結束左鍵拖曳或處理點擊移動
    const wasClick = this.isLeftDragging && this.dragMovedDistance < 6; // 位移小視為點擊
    this.isLeftDragging = false; // 重設狀態
    if (wasClick && typeof x === 'number' && typeof y === 'number') { // 點擊移動
      this.setMoveTargetFromScreen(x, y); // 設定目標點
    } // 判斷結束
  } // endLeftDrag 結束

  updateCameraTransform() { // 更新攝影機位置與朝向
    if (!this.camera) return; // 無攝影機返回
    const distance = this.baseCameraDistance * (this.viewSize / 40); // 距離
    const target = new THREE.Vector3(0, 1.2, 0); // 注視中心

    const cosEl = Math.cos(this.elevation); // 餘弦
    const camX = target.x + distance * cosEl * Math.sin(this.azimuth); // X
    const camY = target.y + distance * Math.sin(this.elevation); // Y
    const camZ = target.z + distance * cosEl * Math.cos(this.azimuth); // Z

    this.camera.position.set(camX, camY, camZ); // 設定座標
    this.camera.lookAt(target); // 朝向中心
  } // updateCameraTransform 結束

  resize(w, h) { // 視窗縮放同步
    this.width = Math.max(1, w); // 寬
    this.height = Math.max(1, h); // 高
    if (this.camera) { // 攝影機
      this.camera.aspect = this.width / this.height; // 寬高比
      this.camera.updateProjectionMatrix(); // 更新矩陣
    } // 判斷結束
    if (this.renderer) { // 渲染器
      this.renderer.setSize(this.width, this.height); // 尺寸
    } // 判斷結束
  } // resize 結束

  render() { // 每影格更新與繪製 3D 場景
    const delta = Math.min(this.clock.getDelta(), 0.05); // 時間差
    const elapsed = this.clock.elapsedTime; // 累計時間

    this.updatePlatformsFloat(elapsed); // 平台浮動
    this.updateAnimatedProps(elapsed); // 設施動畫
    this.updateAgents(delta); // NPC 移動
    this.updatePlayerAndPet(delta); // 玩家與寵物

    if (this.renderer && this.scene && this.camera) { // 繪製
      this.renderer.render(this.scene, this.camera); // 渲染場景
    } // 判斷結束
  } // render 結束
} // PlatformScene3D 類別結束