require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");

// Bot tokenini tekshirish
const token = process.env.BOT_TOKEN;
if (!token) {
  console.error("XATO: BOT_TOKEN .env faylda topilmadi!");
  process.exit(1);
}

/**
 * IPv6 xatolarini (ETIMEDOUT) oldini olish uchun 
 * Telegram API ulanishini IPv4 ga majburlash konfiguratsiyasi
 */
const bot = new TelegramBot(token, {
  polling: true,
  request: {
    agentOptions: {
      family: 4 // IPv4 ulanishini majburlash
    }
  }
});

// Cooldown uchun xotira (Map)
const cooldowns = new Map();
const COOLDOWN_TIME = 15000; // 15 soniya

/**
 * Ma'lum vaqt kutish funksiyasi
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pollinations URL manzilini yaratish
 */
const buildImageUrl = (prompt) => {
  const seed = Math.floor(Math.random() * 1000000);
  const encodedPrompt = encodeURIComponent(prompt);
  return `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&seed=${seed}&nologo=true&enhance=true`;
};

/**
 * Rasm Bufferini yuklab olish (Retry logikasi bilan)
 */
async function generateImageBuffer(prompt, retries = 3) {
  const url = buildImageUrl(prompt);
  
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (error) {
      if (i === retries - 1) throw error;
      console.log(`Retry ${i + 1}/${retries} kutilmoqda...`);
      await sleep(2000); // 2 soniya kutib qayta urinish
    }
  }
}

/**
 * Foydalanuvchi cooldown holatini tekshirish
 */
const checkCooldown = (userId) => {
  const now = Date.now();
  if (cooldowns.has(userId)) {
    const expirationTime = cooldowns.get(userId) + COOLDOWN_TIME;
    if (now < expirationTime) {
      const timeLeft = Math.ceil((expirationTime - now) / 1000);
      return timeLeft;
    }
  }
  cooldowns.set(userId, now);
  return 0;
};

/**
 * Promptni qayta ishlash va foydalanuvchiga yuborish
 */
async function handlePrompt(msg, prompt) {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  // Bo'sh promptni tekshirish
  if (!prompt || prompt.trim().length === 0) {
    return bot.sendMessage(chatId, "Iltimos, rasm tasviri (prompt) yuboring.");
  }

  // Cooldown tekshirish
  const timeLeft = checkCooldown(userId);
  if (timeLeft > 0) {
    return bot.sendMessage(chatId, `Iltimos, biroz kuting. Keyingi rasm uchun ${timeLeft} soniya qoldi.`);
  }

  const waitMsg = await bot.sendMessage(chatId, "Rasm tayyorlanmoqda, iltimos kuting...");

  try {
    const imageBuffer = await generateImageBuffer(prompt);
    
    await bot.sendPhoto(chatId, imageBuffer, {
      caption: `✅ Natija: "${prompt.substring(0, 100)}..."`,
      reply_to_message_id: msg.message_id
    });
  } catch (error) {
    console.error("Generatsiya xatosi:", error);
    bot.sendMessage(chatId, "Rasm yaratishda xatolik yuz berdi. Keyinroq qayta urinib ko'ring.");
  } finally {
    // "Kutilmoqda" xabarini o'chirish
    bot.deleteMessage(chatId, waitMsg.message_id).catch(() => {});
  }
}

// --- BOT KOMANDALARI ---

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 
    "Assalomu alaykum! Men Pollinations AI orqali rasm yaratuvchi botman.\n\n" +
    "Rasm yaratish uchun shunchaki matn yuboring yoki `/img matn` komandasidan foydalaning."
  );
});

bot.onText(/\/help/, (msg) => {
  bot.sendMessage(msg.chat.id, 
    "Yordam bo'limi:\n" +
    "1. Matn yuboring - rasm generatsiya qilinadi.\n" +
    "2. /img <prompt> - rasm generatsiya qilish.\n" +
    "3. Har bir rasm orasida 15 soniya kutishingiz kerak."
  );
});

// /img komandasi uchun
bot.onText(/\/img (.+)/, (msg, match) => {
  handlePrompt(msg, match[1]);
});

// Oddiy matn xabarlari uchun (komanda bo'lmasa)
bot.on("message", (msg) => {
  if (msg.text && !msg.text.startsWith("/")) {
    handlePrompt(msg, msg.text);
  }
});

// Polling xatolarini ushlash
bot.on("polling_error", (error) => {
  console.error(`[Polling Error] ${error.code}: ${error.message}`);
});

// Global xatolarni ushlash (Process crash bo'lmasligi uchun)
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});

console.log("Bot muvaffaqiyatli ishga tushdi...");