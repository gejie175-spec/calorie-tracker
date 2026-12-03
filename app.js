// 熱量日記 v2 — 前端主程式（參考 Cofit 設計）
// 支援：AI 拍照辨識熱量 (Gemini Vision)、三大營養素、211 餐盤、飲水打卡、身體數據曲線
// 同步模式：家裡同 Wi-Fi 自動與本機 C++ 伺服器同步；外出用手機 4G/5G 自動切換單機 PWA 模式

const STORAGE_KEY = "calorie_tracker_v2";
const LEGACY_KEY = "calorie_tracker_v1";
const AI_CONFIG_KEY = "calorie_tracker_ai_cfg";

const FOOD_PRESETS = [
  { name: "白飯 (1碗)", kcal: 280, carbs: 60, protein: 5, fat: 0.5, veg: 0, pro: 0, str: 1, meal: "午餐", light: "yellow" },
  { name: "雞胸肉 (1份)", kcal: 165, carbs: 0, protein: 31, fat: 3.5, veg: 0, pro: 1.5, str: 0, meal: "午餐", light: "green" },
  { name: "茶葉蛋", kcal: 75, carbs: 1, protein: 7, fat: 5, veg: 0, pro: 0.5, str: 0, meal: "早餐", light: "green" },
  { name: "無糖豆漿 (400ml)", kcal: 140, carbs: 8, protein: 14, fat: 6, veg: 0, pro: 1, str: 0, meal: "早餐", light: "green" },
  { name: "御飯糰", kcal: 210, carbs: 36, protein: 5, fat: 4.5, veg: 0, pro: 0.5, str: 1, meal: "早餐", light: "yellow" },
  { name: "健康餐盒 (雞胸)", kcal: 560, carbs: 55, protein: 42, fat: 16, veg: 2, pro: 1.5, str: 1, meal: "午餐", light: "green" },
  { name: "排骨便當", kcal: 860, carbs: 95, protein: 34, fat: 36, veg: 1, pro: 1, str: 1.5, meal: "午餐", light: "red" },
  { name: "燙青菜 (1盤)", kcal: 65, carbs: 7, protein: 3, fat: 2.5, veg: 1.5, pro: 0, str: 0, meal: "晚餐", light: "green" },
  { name: "地瓜 (中條)", kcal: 180, carbs: 42, protein: 3, fat: 0.3, veg: 0, pro: 0, str: 1, meal: "早餐", light: "green" },
  { name: "香蕉 (1根)", kcal: 105, carbs: 27, protein: 1.3, fat: 0.3, veg: 0, pro: 0, str: 0.5, meal: "點心", light: "green" },
  { name: "拿鐵咖啡 (無糖)", kcal: 170, carbs: 13, protein: 9, fat: 9, veg: 0, pro: 0.5, str: 0, meal: "點心", light: "yellow" },
  { name: "珍奶 (微糖)", kcal: 480, carbs: 78, protein: 4, fat: 16, veg: 0, pro: 0, str: 2, meal: "點心", light: "red" },
];

const EXERCISE_PRESETS = [
  { name: "慢跑", met: 8.0 },
  { name: "快走", met: 3.8 },
  { name: "重訓", met: 5.0 },
  { name: "打籃球", met: 6.5 },
  { name: "羽球", met: 5.5 },
  { name: "游泳", met: 7.0 },
  { name: "騎腳踏車", met: 6.0 },
  { name: "跳繩", met: 10.0 },
];

const WEEKDAYS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
const MEAL_ORDER = ["早餐", "午餐", "晚餐", "點心"];
const LIGHT_BADGE = { green: "🟢", yellow: "🟡", red: "🔴" };

let state = {
  profile: {
    gender: "male",
    age: 18,
    heightCm: 170,
    weightKg: 65,
    activityLevel: 1.375,
    goalMode: 0,
    dailyGoal: 2200,
    waterGoal: 2000,
    carbGoal: 240,
    proteinGoal: 130,
    fatGoal: 65,
  },
  entries: [],      // 飲食 & 運動紀錄
  waterByDate: {},  // { "2026-12-01": 1500 }
  bodyLogs: [],     // { date, weight, bodyFat?, waist? }
  themeMode: "dark", // 預設黑金高級感
};

// AI 設定只存於本機裝置瀏覽器（不進 data.json 備份檔，避免外流 API Key）
let aiConfig = {
  apiKey: "",
  model: "gemini-3.5-flash-lite",
};

let selectedDate = formatDate(new Date());
let currentView = "today";
let currentFilter = "all";
let currentExerciseMet = null;
let selectedLight = "green";
let serverSyncAvailable = false;

// 目前待儲存的餐點照片（壓縮後的 dataURL）
let pendingPhotoDataUrl = null;
let pendingPhotoBase64 = null;

// ---------- DOM ----------
const el = {
  syncStatus: document.getElementById("syncStatus"),
  dateBar: document.getElementById("dateBar"),
  datePicker: document.getElementById("datePicker"),
  weekdayLabel: document.getElementById("weekdayLabel"),
  prevDayBtn: document.getElementById("prevDayBtn"),
  nextDayBtn: document.getElementById("nextDayBtn"),
  todayBtn: document.getElementById("todayBtn"),
  toggleThemeBtn: document.getElementById("toggleThemeBtn"),
  themeIcon: document.getElementById("themeIcon"),
  quickSnapTopBtn: document.getElementById("quickSnapTopBtn"),

  // 首頁
  progressRingFg: document.getElementById("progressRingFg"),
  remainingLabel: document.getElementById("remainingLabel"),
  remainingValue: document.getElementById("remainingValue"),
  totalIntake: document.getElementById("totalIntake"),
  totalBurn: document.getElementById("totalBurn"),
  netCalories: document.getElementById("netCalories"),
  dailyGoalDisplay: document.getElementById("dailyGoalDisplay"),
  heroPhotoBtn: document.getElementById("heroPhotoBtn"),
  heroAddFoodBtn: document.getElementById("heroAddFoodBtn"),
  heroAddBurnBtn: document.getElementById("heroAddBurnBtn"),
  carbCurrent: document.getElementById("carbCurrent"),
  carbGoal: document.getElementById("carbGoal"),
  carbBar: document.getElementById("carbBar"),
  proteinCurrent: document.getElementById("proteinCurrent"),
  proteinGoal: document.getElementById("proteinGoal"),
  proteinBar: document.getElementById("proteinBar"),
  fatCurrent: document.getElementById("fatCurrent"),
  fatGoal: document.getElementById("fatGoal"),
  fatBar: document.getElementById("fatBar"),
  plateSegVeg: document.getElementById("plateSegVeg"),
  plateSegPro: document.getElementById("plateSegPro"),
  plateSegStr: document.getElementById("plateSegStr"),
  vegTotal: document.getElementById("vegTotal"),
  proTotal: document.getElementById("proTotal"),
  strTotal: document.getElementById("strTotal"),
  waterGoalDisplay: document.getElementById("waterGoalDisplay"),
  waterCurrent: document.getElementById("waterCurrent"),
  waterBar: document.getElementById("waterBar"),
  waterMinusBtn: document.getElementById("waterMinusBtn"),
  waterPlus250Btn: document.getElementById("waterPlus250Btn"),
  waterPlus500Btn: document.getElementById("waterPlus500Btn"),
  goDiaryBtn: document.getElementById("goDiaryBtn"),
  todayRecentList: document.getElementById("todayRecentList"),

  // 日記頁
  intakeForm: document.getElementById("intakeForm"),
  burnForm: document.getElementById("burnForm"),
  cameraInput: document.getElementById("cameraInput"),
  galleryInput: document.getElementById("galleryInput"),
  aiScannerHint: document.getElementById("aiScannerHint"),
  photoPreviewArea: document.getElementById("photoPreviewArea"),
  photoPreviewImg: document.getElementById("photoPreviewImg"),
  removePhotoBtn: document.getElementById("removePhotoBtn"),
  aiStatusText: document.getElementById("aiStatusText"),
  reAnalyzeBtn: document.getElementById("reAnalyzeBtn"),
  foodPresets: document.getElementById("foodPresets"),
  exercisePresets: document.getElementById("exercisePresets"),
  foodName: document.getElementById("foodName"),
  mealType: document.getElementById("mealType"),
  foodKcal: document.getElementById("foodKcal"),
  foodServings: document.getElementById("foodServings"),
  foodCarbs: document.getElementById("foodCarbs"),
  foodProtein: document.getElementById("foodProtein"),
  foodFat: document.getElementById("foodFat"),
  vegServings: document.getElementById("vegServings"),
  proServings: document.getElementById("proServings"),
  strServings: document.getElementById("strServings"),
  foodNote: document.getElementById("foodNote"),
  exerciseName: document.getElementById("exerciseName"),
  exerciseMinutes: document.getElementById("exerciseMinutes"),
  burnKcal: document.getElementById("burnKcal"),
  metHint: document.getElementById("metHint"),
  diaryTimeline: document.getElementById("diaryTimeline"),
  diaryEmptyState: document.getElementById("diaryEmptyState"),

  // 趨勢頁
  bodyDateBadge: document.getElementById("bodyDateBadge"),
  bodyForm: document.getElementById("bodyForm"),
  bodyWeight: document.getElementById("bodyWeight"),
  bodyFat: document.getElementById("bodyFat"),
  bodyWaist: document.getElementById("bodyWaist"),
  bodyHistoryList: document.getElementById("bodyHistoryList"),
  weightDeltaSummary: document.getElementById("weightDeltaSummary"),
  weightChart: document.getElementById("weightChart"),
  weeklyChart: document.getElementById("weeklyChart"),

  // 設定頁
  profileForm: document.getElementById("profileForm"),
  gender: document.getElementById("gender"),
  age: document.getElementById("age"),
  heightCm: document.getElementById("heightCm"),
  weightKg: document.getElementById("weightKg"),
  activityLevel: document.getElementById("activityLevel"),
  goalMode: document.getElementById("goalMode"),
  bmrPreview: document.getElementById("bmrPreview"),
  tdeePreview: document.getElementById("tdeePreview"),
  recommendedPreview: document.getElementById("recommendedPreview"),
  applyRecommendedBtn: document.getElementById("applyRecommendedBtn"),
  dailyGoalInput: document.getElementById("dailyGoalInput"),
  waterGoalInput: document.getElementById("waterGoalInput"),
  carbGoalInput: document.getElementById("carbGoalInput"),
  proteinGoalInput: document.getElementById("proteinGoalInput"),
  fatGoalInput: document.getElementById("fatGoalInput"),
  geminiApiKey: document.getElementById("geminiApiKey"),
  geminiModel: document.getElementById("geminiModel"),
  toggleKeyVisBtn: document.getElementById("toggleKeyVisBtn"),
  saveAiConfigBtn: document.getElementById("saveAiConfigBtn"),
  testAiBtn: document.getElementById("testAiBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),

  // 彈窗
  photoLightbox: document.getElementById("photoLightbox"),
  lightboxImg: document.getElementById("lightboxImg"),
  toast: document.getElementById("toast"),
};

// ---------- 工具函式 ----------
function formatDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return formatDate(new Date(y, m - 1, d + deltaDays));
}

function getWeekdayText(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const suffix = dateStr === formatDate(new Date()) ? "（今天）" : "";
  return `${WEEKDAYS[dt.getDay()]}${suffix}`;
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add("hidden"), 2500);
}

function round1(num) {
  return Math.round((Number(num) || 0) * 10) / 10;
}

function calculateBmrTdee(p) {
  const base = 10 * Number(p.weightKg) + 6.25 * Number(p.heightCm) - 5 * Number(p.age);
  const bmr = Math.round(p.gender === "male" ? base + 5 : base - 161);
  const tdee = Math.round(bmr * Number(p.activityLevel));
  const recommended = Math.max(1100, tdee + Number(p.goalMode));
  // 依目標方向建議三大營養素比例 (碳水/蛋白/脂肪)
  const mode = Number(p.goalMode);
  const ratios = mode < 0 ? [0.40, 0.30, 0.30] : mode > 0 ? [0.48, 0.27, 0.25] : [0.45, 0.25, 0.30];
  const carbGoal = Math.round((recommended * ratios[0]) / 4);
  const proteinGoal = Math.round((recommended * ratios[1]) / 4);
  const fatGoal = Math.round((recommended * ratios[2]) / 9);
  return { bmr, tdee, recommended, carbGoal, proteinGoal, fatGoal };
}

function estimateBurnKcal(met, minutes) {
  const weight = Number(state.profile.weightKg) || 65;
  return Math.max(1, Math.round(met * weight * (minutes / 60)));
}

function setLightSelection(light) {
  selectedLight = ["green", "yellow", "red"].includes(light) ? light : "green";
  document.querySelectorAll(".light-opt").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.light === selectedLight);
  });
}

// ---------- 圖片壓縮與上傳 ----------
function compressImageFile(file, maxSide = 720, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("無法讀取圖片"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("圖片格式不支援"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = dataUrl.split(",")[1];
        canvas.toBlob(
          (blob) => resolve({ dataUrl, base64, blob }),
          "image/jpeg",
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadPhotoIfServerAvailable(dataUrl) {
  if (!serverSyncAvailable || !dataUrl) return dataUrl;
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const uploadRes = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
    if (uploadRes.ok) {
      const json = await uploadRes.json();
      if (json.ok && json.url) return json.url;
    }
  } catch (_) {}
  return dataUrl;
}

// ---------- 📸 Gemini AI 拍照辨識熱量 ----------
async function analyzeMealPhotoWithGemini(base64Jpeg) {
  if (!aiConfig.apiKey) {
    el.aiStatusText.textContent = "已選好照片（未設定 Gemini API Key，請手動輸入或到「設定」貼上免費 Key 啟用 AI 辨識）";
    return;
  }

  const prompt = `你是台灣專業營養師（參考 Cofit 211 餐盤標準）。請分析這張餐點照片，並只回傳純 JSON 物件，欄位格式如下：
{
  "name": "簡短繁體中文餐點名稱（如：雞腿便當、雞胸肉生菜沙拉）",
  "kcal": 整數預估總熱量,
  "carbs": 碳水化合物克數(數字),
  "protein": 蛋白質克數(數字),
  "fat": 脂肪克數(數字),
  "vegServings": 211餐盤蔬菜份數(0到4之間的0.5倍數),
  "proServings": 211餐盤蛋白質份數(0到4之間的0.5倍數),
  "strServings": 211餐盤澱粉份數(0到4之間的0.5倍數),
  "light": "green" 或 "yellow" 或 "red",
  "advice": "一句25字以內的台灣繁體中文營養建議"
}`;

  // 自動防塞車備援鏈：優先使用者選定模型，遇到 503/滿載 自動無縫切換不塞車模型
  const rawList = [
    aiConfig.model,
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite",
  ];
  const modelsToTry = [...new Set(rawList.filter(Boolean))];
  el.aiStatusText.textContent = "✨ AI 正在分析餐點熱量與營養素...";
  el.reAnalyzeBtn.disabled = true;

  let lastErr = "辨識失敗";
  for (let i = 0; i < modelsToTry.length; i++) {
    const modelName = modelsToTry[i];
    if (i > 0) {
      el.aiStatusText.textContent = `⏳ 尖峰時段塞車，自動切換備援模型 (${modelName})...`;
      await new Promise((r) => setTimeout(r, 600));
    }
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(aiConfig.apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: "image/jpeg", data: base64Jpeg } },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        lastErr = data?.error?.message || `HTTP ${res.status}`;
        continue;
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned);

      // 自動填入表單
      if (parsed.name) el.foodName.value = parsed.name;
      if (Number(parsed.kcal) > 0) el.foodKcal.value = Math.round(Number(parsed.kcal));
      el.foodServings.value = 1;
      el.foodCarbs.value = round1(parsed.carbs);
      el.foodProtein.value = round1(parsed.protein);
      el.foodFat.value = round1(parsed.fat);
      el.vegServings.value = round1(parsed.vegServings);
      el.proServings.value = round1(parsed.proServings);
      el.strServings.value = round1(parsed.strServings);
      setLightSelection(parsed.light);
      if (parsed.advice) el.foodNote.value = parsed.advice;

      el.aiStatusText.textContent = `✅ AI 辨識完成：${parsed.name || "餐點"}（約 ${Math.round(Number(parsed.kcal) || 0)} kcal），可直接微調後儲存！`;
      showToast("AI 已自動填入熱量與三大營養素 ✨");
      el.reAnalyzeBtn.disabled = false;
      return;
    } catch (err) {
      lastErr = err.message || "解析失敗";
    }
  }

  const friendlyErr = /high demand|overloaded|503|quota|429/i.test(lastErr)
    ? "Google 伺服器目前全員尖峰塞車，請等 10～20 秒再點下方按鈕重試"
    : lastErr;
  el.aiStatusText.textContent = `⚠️ AI 辨識失敗：${friendlyErr}（仍可手動填寫並保留照片）`;
  el.reAnalyzeBtn.disabled = false;
}

async function handleSelectedPhoto(file) {
  if (!file) return;
  try {
    el.photoPreviewArea.classList.remove("hidden");
    el.aiStatusText.textContent = "正在處理照片...";
    const { dataUrl, base64 } = await compressImageFile(file);
    pendingPhotoDataUrl = dataUrl;
    pendingPhotoBase64 = base64;
    el.photoPreviewImg.src = dataUrl;
    await analyzeMealPhotoWithGemini(base64);
  } catch (err) {
    showToast(`照片讀取失敗：${err.message}`);
  }
}

function clearPendingPhoto() {
  pendingPhotoDataUrl = null;
  pendingPhotoBase64 = null;
  el.photoPreviewArea.classList.add("hidden");
  el.photoPreviewImg.src = "";
  el.cameraInput.value = "";
  el.galleryInput.value = "";
}

// ---------- 資料載入與同步 ----------
function mergeState(incoming) {
  if (!incoming || typeof incoming !== "object") return;
  if (incoming.profile) state.profile = { ...state.profile, ...incoming.profile };
  if (Array.isArray(incoming.entries)) state.entries = incoming.entries;
  if (incoming.waterByDate && typeof incoming.waterByDate === "object") state.waterByDate = incoming.waterByDate;
  if (Array.isArray(incoming.bodyLogs)) state.bodyLogs = incoming.bodyLogs;
  if (incoming.themeMode) state.themeMode = incoming.themeMode;
}

function loadAiConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (raw) aiConfig = { ...aiConfig, ...JSON.parse(raw) };
  } catch (_) {}
  el.geminiApiKey.value = aiConfig.apiKey || "";
  el.geminiModel.value = aiConfig.model || "gemini-3.8-flash";
  updateAiScannerHint();
}

function updateAiScannerHint() {
  el.aiScannerHint.textContent = aiConfig.apiKey
    ? "✅ 已啟用 Gemini AI：拍下餐點即可自動估算熱量、三大營養素與 211 份數"
    : "拍下餐點可記錄照片；到「👤 設定」貼上免費 Gemini API Key 即可開啟 AI 自動算熱量";
}

async function loadState() {
  const localRaw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
  if (localRaw) {
    try { mergeState(JSON.parse(localRaw)); } catch (_) {}
  }

  if (location.protocol.startsWith("http")) {
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const remote = await res.json();
        serverSyncAvailable = true;
        if (remote && (remote.entries || remote.profile || remote.bodyLogs)) {
          mergeState(remote);
          saveLocalSafely();
        } else if (state.entries.length > 0 || state.bodyLogs.length > 0) {
          await persistToServer();
        }
        el.syncStatus.textContent = "🟢 本機伺服器同步中（電腦與手機共享）";
        return;
      }
    } catch (_) {}
  }

  serverSyncAvailable = false;
  el.syncStatus.textContent = "📱 單機 PWA 模式（4G/5G 離線皆可用）";
}

function saveLocalSafely() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {
    showToast("⚠️ 瀏覽器儲存空間較滿，建議匯出備份並清理舊照片");
  }
}

async function saveState() {
  saveLocalSafely();
  if (serverSyncAvailable) {
    await persistToServer();
  }
}

async function persistToServer() {
  try {
    const res = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!res.ok) throw new Error();
  } catch (_) {
    el.syncStatus.textContent = "⚠️ 本機連線中斷（暫存於此裝置）";
  }
}

// ---------- 分頁導覽 ----------
function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll(".view-section").forEach((sec) => {
    sec.classList.toggle("active", sec.id === `view-${viewName}`);
  });
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  el.dateBar.classList.toggle("hidden", viewName === "settings");
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderAll();
}

function switchEntrySubTab(tab) {
  document.querySelectorAll("[data-entry-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.entryTab === tab);
  });
  el.intakeForm.classList.toggle("hidden", tab !== "intake");
  el.burnForm.classList.toggle("hidden", tab !== "burn");
}

// ---------- 畫面渲染 ----------
function applyTheme() {
  const isLight = state.themeMode === "light";
  document.body.classList.toggle("light", isLight);
  el.themeIcon.textContent = isLight ? "🌙" : "☀️";
}

function renderPresets() {
  el.foodPresets.innerHTML = "";
  FOOD_PRESETS.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = `${LIGHT_BADGE[item.light]} ${item.name} ${item.kcal}`;
    btn.addEventListener("click", () => {
      el.foodName.value = item.name;
      el.foodKcal.value = item.kcal;
      el.foodServings.value = 1;
      el.mealType.value = item.meal;
      el.foodCarbs.value = item.carbs;
      el.foodProtein.value = item.protein;
      el.foodFat.value = item.fat;
      el.vegServings.value = item.veg;
      el.proServings.value = item.pro;
      el.strServings.value = item.str;
      setLightSelection(item.light);
    });
    el.foodPresets.appendChild(btn);
  });

  el.exercisePresets.innerHTML = "";
  EXERCISE_PRESETS.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip burn-chip";
    btn.textContent = item.name;
    btn.addEventListener("click", () => {
      currentExerciseMet = item.met;
      el.exerciseName.value = item.name;
      const mins = Number(el.exerciseMinutes.value) || 30;
      el.burnKcal.value = estimateBurnKcal(item.met, mins);
      el.metHint.textContent = `(依 ${state.profile.weightKg}kg 自動估算)`;
    });
    el.exercisePresets.appendChild(btn);
  });
}

function renderDateHeader() {
  el.datePicker.value = selectedDate;
  el.weekdayLabel.textContent = getWeekdayText(selectedDate);
  el.bodyDateBadge.textContent = selectedDate;
}

function renderTodayOverview() {
  const dayEntries = state.entries.filter((e) => e.date === selectedDate);
  const intakeEntries = dayEntries.filter((e) => e.type === "intake");
  const burnEntries = dayEntries.filter((e) => e.type === "burn");

  const intake = intakeEntries.reduce((s, e) => s + (Number(e.kcal) || 0), 0);
  const burn = burnEntries.reduce((s, e) => s + (Number(e.kcal) || 0), 0);
  const net = intake - burn;
  const goal = Number(state.profile.dailyGoal) || 2000;
  const remaining = goal - net;

  el.totalIntake.textContent = intake.toLocaleString();
  el.totalBurn.textContent = burn.toLocaleString();
  el.netCalories.textContent = net.toLocaleString();
  el.dailyGoalDisplay.textContent = goal.toLocaleString();

  // 圓環
  const circumference = 2 * Math.PI * 74;
  const ratio = Math.max(0, Math.min(1, net / goal));
  el.progressRingFg.style.strokeDasharray = `${circumference}`;
  el.progressRingFg.style.strokeDashoffset = `${circumference * (1 - ratio)}`;

  if (remaining >= 0) {
    el.remainingLabel.textContent = "還可攝取";
    el.remainingValue.textContent = remaining.toLocaleString();
    el.progressRingFg.style.stroke = ratio > 0.9 ? "var(--burn)" : "var(--primary)";
  } else {
    el.remainingLabel.textContent = "已超出目標";
    el.remainingValue.textContent = Math.abs(remaining).toLocaleString();
    el.progressRingFg.style.stroke = "var(--warn)";
  }

  // 三大營養素
  const carbs = round1(intakeEntries.reduce((s, e) => s + (Number(e.carbs) || 0), 0));
  const protein = round1(intakeEntries.reduce((s, e) => s + (Number(e.protein) || 0), 0));
  const fat = round1(intakeEntries.reduce((s, e) => s + (Number(e.fat) || 0), 0));
  const cGoal = Number(state.profile.carbGoal) || 240;
  const pGoal = Number(state.profile.proteinGoal) || 130;
  const fGoal = Number(state.profile.fatGoal) || 65;

  el.carbCurrent.textContent = carbs;
  el.carbGoal.textContent = cGoal;
  el.carbBar.style.width = `${Math.min(100, (carbs / cGoal) * 100)}%`;

  el.proteinCurrent.textContent = protein;
  el.proteinGoal.textContent = pGoal;
  el.proteinBar.style.width = `${Math.min(100, (protein / pGoal) * 100)}%`;

  el.fatCurrent.textContent = fat;
  el.fatGoal.textContent = fGoal;
  el.fatBar.style.width = `${Math.min(100, (fat / fGoal) * 100)}%`;

  // 211 餐盤
  const veg = round1(intakeEntries.reduce((s, e) => s + (Number(e.vegServings) || 0), 0));
  const pro = round1(intakeEntries.reduce((s, e) => s + (Number(e.proServings) || 0), 0));
  const str = round1(intakeEntries.reduce((s, e) => s + (Number(e.strServings) || 0), 0));
  el.vegTotal.textContent = veg;
  el.proTotal.textContent = pro;
  el.strTotal.textContent = str;

  const totalParts = veg + pro + str;
  if (totalParts > 0) {
    const vPct = Math.round((veg / totalParts) * 100);
    const pPct = Math.round((pro / totalParts) * 100);
    const sPct = Math.max(0, 100 - vPct - pPct);
    el.plateSegVeg.style.width = `${vPct}%`;
    el.plateSegPro.style.width = `${pPct}%`;
    el.plateSegStr.style.width = `${sPct}%`;
    el.plateSegVeg.textContent = vPct >= 16 ? `菜 ${vPct}%` : "";
    el.plateSegPro.textContent = pPct >= 16 ? `肉 ${pPct}%` : "";
    el.plateSegStr.textContent = sPct >= 16 ? `澱 ${sPct}%` : "";
  } else {
    el.plateSegVeg.style.width = "50%";
    el.plateSegPro.style.width = "25%";
    el.plateSegStr.style.width = "25%";
    el.plateSegVeg.textContent = "理想 2 份菜";
    el.plateSegPro.textContent = "1 肉";
    el.plateSegStr.textContent = "1 澱";
  }

  // 飲水
  const water = Number(state.waterByDate[selectedDate]) || 0;
  const wGoal = Number(state.profile.waterGoal) || 2000;
  el.waterGoalDisplay.textContent = wGoal;
  el.waterCurrent.textContent = water.toLocaleString();
  el.waterBar.style.width = `${Math.min(100, (water / wGoal) * 100)}%`;

  // 今日速覽（最多顯示最新 4 筆）
  const recent = [...dayEntries].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4);
  el.todayRecentList.innerHTML = "";
  if (recent.length === 0) {
    el.todayRecentList.innerHTML = `<div class="empty-state"><small>今天還沒有飲食或運動紀錄，點上方按鈕開始吧！</small></div>`;
  } else {
    recent.forEach((item) => el.todayRecentList.appendChild(createDiaryItemElement(item)));
  }
}

function createDiaryItemElement(entry) {
  const wrap = document.createElement("div");
  wrap.className = "diary-item";
  const isIntake = entry.type === "intake";
  const sign = isIntake ? "+" : "−";
  const badge = isIntake ? (LIGHT_BADGE[entry.light] || "🟢") : "🏃";

  if (entry.photo) {
    const img = document.createElement("img");
    img.className = "diary-thumb";
    img.src = entry.photo;
    img.alt = entry.name;
    img.addEventListener("click", () => {
      el.lightboxImg.src = entry.photo;
      el.photoLightbox.classList.remove("hidden");
    });
    wrap.appendChild(img);
  }

  const body = document.createElement("div");
  body.className = "diary-body";

  const top = document.createElement("div");
  top.className = "diary-top";

  const nameEl = document.createElement("div");
  nameEl.className = "diary-name";
  nameEl.textContent = `${badge} ${entry.name}`;

  const rightBox = document.createElement("div");
  rightBox.style.display = "flex";
  rightBox.style.alignItems = "center";
  rightBox.style.gap = "4px";

  const kcalEl = document.createElement("span");
  kcalEl.className = `diary-kcal ${entry.type}`;
  kcalEl.textContent = `${sign}${entry.kcal} kcal`;

  const delBtn = document.createElement("button");
  delBtn.className = "delete-btn";
  delBtn.textContent = "🗑";
  delBtn.title = "刪除";
  delBtn.addEventListener("click", async () => {
    state.entries = state.entries.filter((x) => x.id !== entry.id);
    await saveState();
    renderAll();
    showToast("已刪除紀錄");
  });

  rightBox.append(kcalEl, delBtn);
  top.append(nameEl, rightBox);
  body.appendChild(top);

  const meta = document.createElement("div");
  meta.className = "diary-macros";
  if (isIntake) {
    const parts = [`${entry.meal || "飲食"} · ${entry.servings || 1} 份`];
    if (entry.carbs || entry.protein || entry.fat) {
      parts.push(`碳 ${round1(entry.carbs)}g · 蛋 ${round1(entry.protein)}g · 脂 ${round1(entry.fat)}g`);
    }
    meta.textContent = parts.join(" | ");
  } else {
    meta.textContent = `運動 ${entry.minutes || 0} 分鐘`;
  }
  body.appendChild(meta);

  if (entry.note) {
    const noteEl = document.createElement("div");
    noteEl.className = "diary-note";
    noteEl.textContent = `💡 ${entry.note}`;
    body.appendChild(noteEl);
  }

  wrap.appendChild(body);
  return wrap;
}

function renderDiaryTimeline() {
  const dayEntries = state.entries
    .filter((e) => e.date === selectedDate)
    .filter((e) => currentFilter === "all" || e.type === currentFilter)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  el.diaryTimeline.innerHTML = "";
  if (dayEntries.length === 0) {
    el.diaryEmptyState.classList.remove("hidden");
    return;
  }
  el.diaryEmptyState.classList.add("hidden");

  const groups = [];
  MEAL_ORDER.forEach((meal) => {
    const items = dayEntries.filter((e) => e.type === "intake" && (e.meal || "點心") === meal);
    if (items.length > 0) {
      const sum = items.reduce((s, e) => s + e.kcal, 0);
      groups.push({ title: meal, sub: `+${sum} kcal`, items });
    }
  });
  const burns = dayEntries.filter((e) => e.type === "burn");
  if (burns.length > 0) {
    const sum = burns.reduce((s, e) => s + e.kcal, 0);
    groups.push({ title: "運動消耗", sub: `−${sum} kcal`, items: burns });
  }

  groups.forEach((g) => {
    const sec = document.createElement("div");
    sec.className = "diary-group";
    sec.innerHTML = `<div class="diary-group-title"><span>${g.title}</span><span>${g.sub}</span></div>`;
    g.items.forEach((item) => sec.appendChild(createDiaryItemElement(item)));
    el.diaryTimeline.appendChild(sec);
  });
}

function renderBodyAndTrends() {
  // 預填當日身體數據（若有）
  const todayLog = state.bodyLogs.find((b) => b.date === selectedDate);
  if (todayLog) {
    el.bodyWeight.value = todayLog.weight;
    el.bodyFat.value = todayLog.bodyFat ?? "";
    el.bodyWaist.value = todayLog.waist ?? "";
  } else {
    el.bodyWeight.placeholder = String(state.profile.weightKg || 65);
  }

  // 最近紀錄列表
  const sorted = [...state.bodyLogs].sort((a, b) => b.date.localeCompare(a.date));
  el.bodyHistoryList.innerHTML = "";
  if (sorted.length === 0) {
    el.bodyHistoryList.innerHTML = `<li class="body-history-item" style="color:var(--text-muted)">尚無體重紀錄，馬上新增第一筆吧！</li>`;
  } else {
    sorted.slice(0, 10).forEach((log) => {
      const li = document.createElement("li");
      li.className = "body-history-item";
      const extras = [];
      if (log.bodyFat) extras.push(`體脂 ${log.bodyFat}%`);
      if (log.waist) extras.push(`腰圍 ${log.waist}cm`);
      li.innerHTML = `
        <span><strong>${log.date}</strong> · ${log.weight} kg ${extras.length ? `(${extras.join(" / ")})` : ""}</span>
        <button class="delete-btn" aria-label="刪除">🗑</button>
      `;
      li.querySelector(".delete-btn").addEventListener("click", async () => {
        state.bodyLogs = state.bodyLogs.filter((x) => x.date !== log.date);
        await saveState();
        renderAll();
        showToast("已刪除身體紀錄");
      });
      el.bodyHistoryList.appendChild(li);
    });
  }

  // 體重折線圖（最多近 14 筆）
  const asc = [...state.bodyLogs].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  if (asc.length === 0) {
    el.weightDeltaSummary.textContent = "尚無紀錄";
    el.weightChart.innerHTML = `<div class="empty-state"><small>新增 2 筆以上體重紀錄後，會自動繪製變化曲線 📈</small></div>`;
  } else {
    const latest = asc[asc.length - 1].weight;
    const first = asc[0].weight;
    const diff = round1(latest - first);
    el.weightDeltaSummary.textContent = asc.length >= 2
      ? `最新 ${latest} kg（區間 ${diff > 0 ? "+" : ""}${diff} kg）`
      : `最新 ${latest} kg`;

    const w = 440, h = 190, padL = 36, padR = 18, padT = 20, padB = 30;
    const vals = asc.map((x) => Number(x.weight));
    const minW = Math.floor(Math.min(...vals) - 1);
    const maxW = Math.ceil(Math.max(...vals) + 1);
    const span = Math.max(1, maxW - minW);
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const pts = asc.map((item, i) => {
      const x = asc.length === 1 ? padL + plotW / 2 : padL + (i / (asc.length - 1)) * plotW;
      const y = padT + plotH - ((item.weight - minW) / span) * plotH;
      return { x, y, ...item };
    });

    const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const dots = pts.map((p) => `
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="var(--primary)" stroke="var(--surface)" stroke-width="2">
        <title>${p.date}: ${p.weight} kg</title>
      </circle>
      <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--text)" font-weight="700">${p.weight}</text>
      <text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${p.date.slice(5).replace("-", "/")}</text>
    `).join("");

    el.weightChart.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="體重變化折線圖">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border)" />
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${maxW}</text>
        <text x="${padL - 6}" y="${padT + plotH + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${minW}</text>
        ${pts.length >= 2 ? `<polyline fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${polyline}" />` : ""}
        ${dots}
      </svg>
    `;
  }

  // 近 7 天熱量長條圖
  renderWeeklyChart();
}

function renderWeeklyChart() {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dateStr = shiftDate(selectedDate, -i);
    const dayEntries = state.entries.filter((e) => e.date === dateStr);
    const intake = dayEntries.filter((e) => e.type === "intake").reduce((s, e) => s + e.kcal, 0);
    const burn = dayEntries.filter((e) => e.type === "burn").reduce((s, e) => s + e.kcal, 0);
    days.push({ dateStr, label: dateStr.slice(5).replace("-", "/"), intake, burn });
  }

  const goal = Number(state.profile.dailyGoal) || 2000;
  const maxVal = Math.max(goal * 1.15, ...days.map((d) => Math.max(d.intake, d.burn)), 500);
  const w = 520, h = 195, padT = 18, padB = 30, padL = 12, padR = 12;
  const plotH = h - padT - padB;
  const colW = (w - padL - padR) / 7;
  const goalY = padT + plotH - (goal / maxVal) * plotH;

  let bars = "";
  days.forEach((d, idx) => {
    const cx = padL + idx * colW + colW / 2;
    const bw = 15;
    const ih = (d.intake / maxVal) * plotH;
    const bh = (d.burn / maxVal) * plotH;
    const active = d.dateStr === selectedDate;
    bars += `
      <g class="chart-day" data-date="${d.dateStr}" style="cursor:pointer">
        ${active ? `<rect x="${cx - 26}" y="${padT - 6}" width="52" height="${plotH + 28}" rx="8" fill="var(--primary-soft)" />` : ""}
        <rect x="${cx - bw - 2}" y="${padT + plotH - ih}" width="${bw}" height="${Math.max(2, ih)}" rx="4" fill="var(--intake)">
          <title>${d.label} 攝取 ${d.intake} kcal</title>
        </rect>
        <rect x="${cx + 2}" y="${padT + plotH - bh}" width="${bw}" height="${Math.max(2, bh)}" rx="4" fill="var(--burn)">
          <title>${d.label} 消耗 ${d.burn} kcal</title>
        </rect>
        <text x="${cx}" y="${h - 10}" text-anchor="middle" font-size="11" fill="${active ? "var(--text)" : "var(--text-muted)"}" font-weight="${active ? "700" : "500"}">${d.label}</text>
      </g>
    `;
  });

  el.weeklyChart.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="近七天熱量長條圖">
      <line x1="${padL}" y1="${goalY}" x2="${w - padR}" y2="${goalY}" stroke="var(--primary)" stroke-width="1.5" stroke-dasharray="5 4" />
      <text x="${w - padR - 2}" y="${Math.max(12, goalY - 4)}" text-anchor="end" font-size="10" fill="var(--primary-dark)" font-weight="700">目標 ${goal}</text>
      ${bars}
    </svg>
  `;

  el.weeklyChart.querySelectorAll(".chart-day").forEach((g) => {
    g.addEventListener("click", () => {
      selectedDate = g.dataset.date;
      switchView("diary");
    });
  });
}

function renderSettingsForm() {
  const p = state.profile;
  el.gender.value = p.gender;
  el.age.value = p.age;
  el.heightCm.value = p.heightCm;
  el.weightKg.value = p.weightKg;
  el.activityLevel.value = String(p.activityLevel);
  el.goalMode.value = String(p.goalMode);
  el.dailyGoalInput.value = p.dailyGoal;
  el.waterGoalInput.value = p.waterGoal || 2000;
  el.carbGoalInput.value = p.carbGoal || 240;
  el.proteinGoalInput.value = p.proteinGoal || 130;
  el.fatGoalInput.value = p.fatGoal || 65;
  updateTdeePreview();
}

function updateTdeePreview() {
  const res = calculateBmrTdee({
    gender: el.gender.value,
    age: Number(el.age.value) || 18,
    heightCm: Number(el.heightCm.value) || 170,
    weightKg: Number(el.weightKg.value) || 65,
    activityLevel: Number(el.activityLevel.value) || 1.375,
    goalMode: Number(el.goalMode.value) || 0,
  });
  el.bmrPreview.textContent = res.bmr;
  el.tdeePreview.textContent = res.tdee;
  el.recommendedPreview.textContent = res.recommended;
  return res;
}

function renderAll() {
  applyTheme();
  renderDateHeader();
  renderTodayOverview();
  renderDiaryTimeline();
  renderBodyAndTrends();
}

// ---------- 事件綁定 ----------
function bindEvents() {
  // 底部 4 分頁切換
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // 日期切換
  el.prevDayBtn.addEventListener("click", () => { selectedDate = shiftDate(selectedDate, -1); renderAll(); });
  el.nextDayBtn.addEventListener("click", () => { selectedDate = shiftDate(selectedDate, 1); renderAll(); });
  el.todayBtn.addEventListener("click", () => { selectedDate = formatDate(new Date()); renderAll(); });
  el.datePicker.addEventListener("change", () => { if (el.datePicker.value) { selectedDate = el.datePicker.value; renderAll(); } });

  // 主題切換（黑金深色 ↔ 象牙白金）
  el.toggleThemeBtn.addEventListener("click", async () => {
    state.themeMode = state.themeMode === "light" ? "dark" : "light";
    await saveState();
    applyTheme();
  });

  // 快捷跳轉按鈕
  const jumpToPhoto = () => {
    switchView("diary");
    switchEntrySubTab("intake");
    setTimeout(() => el.cameraInput.click(), 80);
  };
  el.quickSnapTopBtn.addEventListener("click", jumpToPhoto);
  el.heroPhotoBtn.addEventListener("click", jumpToPhoto);
  el.heroAddFoodBtn.addEventListener("click", () => { switchView("diary"); switchEntrySubTab("intake"); el.foodName.focus(); });
  el.heroAddBurnBtn.addEventListener("click", () => { switchView("diary"); switchEntrySubTab("burn"); el.exerciseName.focus(); });
  el.goDiaryBtn.addEventListener("click", () => switchView("diary"));

  // 飲水按鈕
  const addWater = async (delta) => {
    const cur = Number(state.waterByDate[selectedDate]) || 0;
    state.waterByDate[selectedDate] = Math.max(0, cur + delta);
    await saveState();
    renderTodayOverview();
    showToast(delta > 0 ? `💧 喝水 +${delta} ml！` : `已扣除 ${Math.abs(delta)} ml`);
  };
  el.waterMinusBtn.addEventListener("click", () => addWater(-250));
  el.waterPlus250Btn.addEventListener("click", () => addWater(250));
  el.waterPlus500Btn.addEventListener("click", () => addWater(500));

  // 日記內分頁與篩選
  document.querySelectorAll("[data-entry-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchEntrySubTab(btn.dataset.entryTab));
  });
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.dataset.filter;
      renderDiaryTimeline();
    });
  });

  // 燈號選擇
  document.querySelectorAll(".light-opt").forEach((btn) => {
    btn.addEventListener("click", () => setLightSelection(btn.dataset.light));
  });

  // 拍照 / 選照片
  el.cameraInput.addEventListener("change", (e) => handleSelectedPhoto(e.target.files?.[0]));
  el.galleryInput.addEventListener("change", (e) => handleSelectedPhoto(e.target.files?.[0]));
  el.removePhotoBtn.addEventListener("click", clearPendingPhoto);
  el.reAnalyzeBtn.addEventListener("click", () => {
    if (pendingPhotoBase64) analyzeMealPhotoWithGemini(pendingPhotoBase64);
  });

  // 運動時間連動
  el.exerciseMinutes.addEventListener("input", () => {
    if (currentExerciseMet) {
      const mins = Number(el.exerciseMinutes.value) || 0;
      if (mins > 0) el.burnKcal.value = estimateBurnKcal(currentExerciseMet, mins);
    }
  });
  el.exerciseName.addEventListener("input", () => {
    const matched = EXERCISE_PRESETS.find((x) => x.name === el.exerciseName.value.trim());
    currentExerciseMet = matched ? matched.met : null;
    if (!currentExerciseMet) el.metHint.textContent = "";
  });

  // 儲存飲食紀錄
  el.intakeForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = el.foodName.value.trim();
    const unitKcal = Number(el.foodKcal.value);
    const servings = Number(el.foodServings.value) || 1;
    if (!name || !(unitKcal > 0)) return;

    const photoUrl = pendingPhotoDataUrl ? await uploadPhotoIfServerAvailable(pendingPhotoDataUrl) : null;
    const totalKcal = Math.round(unitKcal * servings);

    state.entries.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: selectedDate,
      type: "intake",
      name,
      meal: el.mealType.value,
      servings,
      kcal: totalKcal,
      carbs: round1((Number(el.foodCarbs.value) || 0) * servings),
      protein: round1((Number(el.foodProtein.value) || 0) * servings),
      fat: round1((Number(el.foodFat.value) || 0) * servings),
      vegServings: round1((Number(el.vegServings.value) || 0) * servings),
      proServings: round1((Number(el.proServings.value) || 0) * servings),
      strServings: round1((Number(el.strServings.value) || 0) * servings),
      light: selectedLight,
      note: el.foodNote.value.trim(),
      photo: photoUrl,
      createdAt: Date.now(),
    });

    el.intakeForm.reset();
    el.foodServings.value = 1;
    el.foodCarbs.value = 0;
    el.foodProtein.value = 0;
    el.foodFat.value = 0;
    el.vegServings.value = 0;
    el.proServings.value = 0;
    el.strServings.value = 0;
    setLightSelection("green");
    clearPendingPhoto();

    await saveState();
    renderAll();
    showToast(`已記錄「${name}」+${totalKcal} kcal`);
  });

  // 儲存運動紀錄
  el.burnForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = el.exerciseName.value.trim();
    const minutes = Number(el.exerciseMinutes.value) || 0;
    const kcal = Math.round(Number(el.burnKcal.value));
    if (!name || !(kcal > 0)) return;

    state.entries.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: selectedDate,
      type: "burn",
      name,
      minutes,
      kcal,
      createdAt: Date.now(),
    });

    el.exerciseName.value = "";
    el.burnKcal.value = "";
    el.metHint.textContent = "";
    currentExerciseMet = null;
    await saveState();
    renderAll();
    showToast(`已記錄運動「${name}」−${kcal} kcal`);
  });

  // 儲存身體數據
  el.bodyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const weight = round1(el.bodyWeight.value);
    if (!(weight > 0)) return;
    const bodyFat = el.bodyFat.value ? round1(el.bodyFat.value) : null;
    const waist = el.bodyWaist.value ? round1(el.bodyWaist.value) : null;

    state.bodyLogs = state.bodyLogs.filter((x) => x.date !== selectedDate);
    state.bodyLogs.push({ date: selectedDate, weight, bodyFat, waist });
    // 同時更新最新體重到個人檔案，讓運動熱量估算更準
    state.profile.weightKg = weight;

    await saveState();
    renderSettingsForm();
    renderAll();
    showToast(`已記錄 ${selectedDate} 體重 ${weight} kg`);
  });

  // 設定頁 TDEE 計算
  [el.gender, el.age, el.heightCm, el.weightKg, el.activityLevel, el.goalMode].forEach((input) => {
    input.addEventListener("input", updateTdeePreview);
    input.addEventListener("change", updateTdeePreview);
  });

  el.applyRecommendedBtn.addEventListener("click", () => {
    const r = updateTdeePreview();
    el.dailyGoalInput.value = r.recommended;
    el.carbGoalInput.value = r.carbGoal;
    el.proteinGoalInput.value = r.proteinGoal;
    el.fatGoalInput.value = r.fatGoal;
    showToast("已套用建議熱量與三大營養素目標");
  });

  el.profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    state.profile = {
      gender: el.gender.value,
      age: Number(el.age.value),
      heightCm: Number(el.heightCm.value),
      weightKg: Number(el.weightKg.value),
      activityLevel: Number(el.activityLevel.value),
      goalMode: Number(el.goalMode.value),
      dailyGoal: Number(el.dailyGoalInput.value),
      waterGoal: Number(el.waterGoalInput.value) || 2000,
      carbGoal: Number(el.carbGoalInput.value) || 240,
      proteinGoal: Number(el.proteinGoalInput.value) || 130,
      fatGoal: Number(el.fatGoalInput.value) || 65,
    };
    await saveState();
    renderAll();
    showToast("目標設定已儲存！");
  });

  // AI 設定
  el.toggleKeyVisBtn.addEventListener("click", () => {
    const isPwd = el.geminiApiKey.type === "password";
    el.geminiApiKey.type = isPwd ? "text" : "password";
    el.toggleKeyVisBtn.textContent = isPwd ? "隱藏" : "顯示";
  });

  el.saveAiConfigBtn.addEventListener("click", () => {
    aiConfig.apiKey = el.geminiApiKey.value.trim();
    aiConfig.model = el.geminiModel.value;
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(aiConfig));
    updateAiScannerHint();
    showToast(aiConfig.apiKey ? "Gemini AI 設定已儲存！" : "已清除 API Key");
  });

  el.testAiBtn.addEventListener("click", async () => {
    const key = el.geminiApiKey.value.trim();
    const model = el.geminiModel.value;
    if (!key) { showToast("請先輸入 Gemini API Key"); return; }
    showToast("正在測試 Gemini API 連線...");
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: "回覆OK兩字即可" }] }] }),
      });
      if (res.ok) {
        showToast("✅ 連線成功！拍照辨識功能可以正常使用");
      } else {
        const d = await res.json();
        showToast(`❌ 測試失敗：${d?.error?.message || res.status}`);
      }
    } catch (_) {
      showToast("❌ 無法連線至 Google API，請確認網路");
    }
  });

  // 匯出 / 匯入 JSON 備份
  el.exportBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `熱量日記備份-${formatDate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已匯出 JSON 備份檔");
  });

  el.importInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object") throw new Error();
      mergeState(parsed);
      await saveState();
      renderSettingsForm();
      renderAll();
      showToast("備份匯入成功！");
    } catch (_) {
      showToast("匯入失敗：JSON 檔案格式不正確");
    } finally {
      e.target.value = "";
    }
  });

  // Lightbox 關閉
  el.photoLightbox.addEventListener("click", () => el.photoLightbox.classList.add("hidden"));
}

// ---------- 啟動 ----------
(async function init() {
  renderPresets();
  loadAiConfig();
  bindEvents();
  await loadState();
  renderSettingsForm();
  renderAll();
})();
