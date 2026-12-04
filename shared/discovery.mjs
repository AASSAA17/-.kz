// Ranking describes catalogue attributes; it does not predict creative quality.
export const shootScenes = [
  { id: "portrait", title: "Портрет и личная история", short: "Портрет", description: "Свет, настроение и человек в кадре.", image: "loft", icon: "users", preferences: ["Естественный свет", "Гримёрная", "Реквизит"] },
  { id: "product", title: "Бренд и предметная съёмка", short: "Бренд и предметы", description: "Фон и свет, которые работают на продукт.", image: "cyclorama", icon: "spark", preferences: ["Циклорама", "Постоянный свет", "Гримёрная"] },
  { id: "lifestyle", title: "Семья и lifestyle", short: "Lifestyle", description: "Живые детали и естественная атмосфера.", image: "garden", icon: "sun", preferences: ["Растения", "Естественный свет", "Реквизит"] },
  { id: "video", title: "Клип и большая постановка", short: "Видео и клип", description: "Место для команды, техники и движения.", image: "hangar", icon: "camera", preferences: ["Высокие потолки", "Грузовой вход", "Электричество"] },
];

export const startPeriods = [
  { id: "any", label: "Любое время", hint: "09:00–21:00", from: "09:00", through: "21:00", icon: "clock" },
  { id: "morning", label: "Утро", hint: "Начало 09:00–12:00", from: "09:00", through: "12:00", icon: "sun" },
  { id: "day", label: "День", hint: "Начало 12:00–17:00", from: "12:00", through: "17:00", icon: "sun" },
  { id: "evening", label: "Вечер", hint: "Начало 17:00–21:00", from: "17:00", through: "21:00", icon: "moon" },
];

export function rankSpaces(catalog, { scene, crew, budget, duration, amenities }, timesById) {
  const preferences = shootScenes.find((item) => item.id === scene).preferences;
  return catalog.flatMap((location) => {
    const total = location.price * duration;
    const times = timesById.get(location.id) || [];
    if (location.capacity < crew || (budget && total > budget) || !times.length ||
        !amenities.every((name) => location.amenities.includes(name))) return [];
    const matched = preferences.filter((name) => location.amenities.includes(name));
    const score = matched.reduce((sum, name) => sum + preferences.length - preferences.indexOf(name), 0);
    return [{ ...location, total, times, matchedPreferences: matched, score }];
  }).sort((a, b) => b.score - a.score || a.total - b.total || a.id.localeCompare(b.id));
}
