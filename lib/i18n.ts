export const LANGS = ['en', 'zh', 'id'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAMES: Record<Lang, string> = { en: 'English', zh: '中文', id: 'Bahasa Indonesia' };
export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

const en = {
  enterTitle: 'Enter your access code', enterHelp: 'Your time starts the first time you use the code.', code: 'Access code', enter: 'Start chatting', entering: 'Checking…',
  err_unknown: 'That code doesn’t exist. Check each group of letters and numbers.', err_expired: 'This code has run out of time. Ask for a new one.',
  err_revoked: 'This code was switched off. Ask the person who gave it to you.', err_slow: 'Too many tries. Wait 10 minutes and try again.',
  err_generic: 'Something went wrong. Please try again.', newChat: 'New chat', chats: 'Chats', noChats: 'Your chats will be listed here.', model: 'Model',
  placeholder: 'Write a message', send: 'Send', stop: 'Stop', used: 'used', timeLeft: '{t} left', leave: 'Leave', remove: 'Delete chat', removeAsk: 'Delete this chat for good?',
  hello: 'What would you like to work on?', dark: 'Dark mode', light: 'Light mode', language: 'Language', menu: 'Menu', close: 'Close', copy: 'Copy', copied: 'Copied',
  stopped: 'Stopped.', cutOff: 'The reply reached its length limit.', demo: 'Demo mode: replies are written by a script, not by an AI model.',
  err_budget: 'This code’s usage is finished. Ask for more, or for a new code.', err_ended: 'Your access has ended.', err_busy: 'A few replies are still being written. Wait for one to finish.',
  err_provider_busy: 'This model is very busy. Try again, or pick another model.', err_provider_failed: 'This model didn’t answer. You were not charged. Try again or pick another model.',
  err_provider_refused: 'The model declined to answer this message.', previous: 'Previous slide', next: 'Next slide', d: 'days', h: 'hours', m: 'min', you: 'You',
};
export type Words = typeof en;

const zh: Words = {
  enterTitle: '输入访问码', enterHelp: '首次使用访问码时开始计时。', code: '访问码', enter: '开始聊天', entering: '正在验证…',
  err_unknown: '没有找到这个访问码，请逐组核对字母和数字。', err_expired: '这个访问码已到期，请索取新的访问码。', err_revoked: '这个访问码已被停用，请联系提供者。',
  err_slow: '尝试次数过多，请等待 10 分钟后再试。', err_generic: '出现问题，请重试。', newChat: '新对话', chats: '对话', noChats: '你的对话会显示在这里。', model: '模型',
  placeholder: '输入消息', send: '发送', stop: '停止', used: '已用', timeLeft: '剩余 {t}', leave: '退出', remove: '删除对话', removeAsk: '确定永久删除这个对话吗？',
  hello: '今天想做些什么？', dark: '深色模式', light: '浅色模式', language: '语言', menu: '菜单', close: '关闭', copy: '复制', copied: '已复制',
  stopped: '已停止。', cutOff: '回复已达到长度上限。', demo: '演示模式：回复由脚本生成，并非来自 AI 模型。',
  err_budget: '这个访问码的用量已用完，请申请更多用量或新的访问码。', err_ended: '你的访问已结束。', err_busy: '还有回复正在生成，请等其中一条完成。',
  err_provider_busy: '该模型当前繁忙，请重试或选择其他模型。', err_provider_failed: '该模型没有回应，本次未计费。请重试或选择其他模型。',
  err_provider_refused: '该模型拒绝回答这条消息。', previous: '上一张', next: '下一张', d: '天', h: '小时', m: '分钟', you: '你',
};

const id: Words = {
  enterTitle: 'Masukkan kode akses', enterHelp: 'Waktu mulai berjalan saat kode pertama kali dipakai.', code: 'Kode akses', enter: 'Mulai chat', entering: 'Memeriksa…',
  err_unknown: 'Kode itu tidak ditemukan. Periksa setiap kelompok huruf dan angka.', err_expired: 'Waktu kode ini sudah habis. Minta kode baru.',
  err_revoked: 'Kode ini dinonaktifkan. Hubungi orang yang memberikannya.', err_slow: 'Terlalu banyak percobaan. Tunggu 10 menit lalu coba lagi.',
  err_generic: 'Terjadi masalah. Silakan coba lagi.', newChat: 'Chat baru', chats: 'Chat', noChats: 'Chat Anda akan muncul di sini.', model: 'Model',
  placeholder: 'Tulis pesan', send: 'Kirim', stop: 'Berhenti', used: 'terpakai', timeLeft: 'sisa {t}', leave: 'Keluar', remove: 'Hapus chat', removeAsk: 'Hapus chat ini selamanya?',
  hello: 'Apa yang ingin Anda kerjakan?', dark: 'Mode gelap', light: 'Mode terang', language: 'Bahasa', menu: 'Menu', close: 'Tutup', copy: 'Salin', copied: 'Tersalin',
  stopped: 'Dihentikan.', cutOff: 'Balasan mencapai batas panjang.', demo: 'Mode demo: balasan ditulis oleh skrip, bukan oleh model AI.',
  err_budget: 'Kuota kode ini sudah habis. Minta tambahan atau kode baru.', err_ended: 'Akses Anda sudah berakhir.', err_busy: 'Masih ada balasan yang sedang ditulis. Tunggu salah satunya selesai.',
  err_provider_busy: 'Model ini sedang sibuk. Coba lagi atau pilih model lain.', err_provider_failed: 'Model ini tidak menjawab. Anda tidak dikenai biaya. Coba lagi atau pilih model lain.',
  err_provider_refused: 'Model menolak menjawab pesan ini.', previous: 'Slide sebelumnya', next: 'Slide berikutnya', d: 'hari', h: 'jam', m: 'menit', you: 'Anda',
};

export const WORDS: Record<Lang, Words> = { en, zh, id };

/** Cookie first, then what the browser asks for. */
export function pickLang(cookie: string | undefined, accept: string | null): Lang {
  if (isLang(cookie)) return cookie;
  for (const part of (accept ?? '').split(',')) {
    const tag = part.trim().slice(0, 2).toLowerCase();
    if (isLang(tag)) return tag;
    if (tag === 'ms') return 'id';
  }
  return 'en';
}

export function timeLeft(ms: number, w: Words): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const t = minutes >= 2880 ? `${Math.floor(minutes / 1440)} ${w.d}` : minutes >= 120 ? `${Math.floor(minutes / 60)} ${w.h}` : `${minutes} ${w.m}`;
  return w.timeLeft.replace('{t}', t);
}
