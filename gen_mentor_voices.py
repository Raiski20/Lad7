import asyncio
import os
import edge_tts
from edge_tts.exceptions import NoAudioReceived, ConnectionClosedBeforeAudio

OUT_DIR = "assets/voice/mentor"
os.makedirs(OUT_DIR, exist_ok=True)

# Голос наставника. Если Svetlana перегружена — попробуйте "ru-RU-DmitryNeural"
VOICE = "ru-RU-SvetlanaNeural"
RATE = "+5%"
PITCH = "+3Hz"

# Пауза между запросами (сек), чтобы сервис не резал соединение
DELAY_BETWEEN = 2.0
MAX_ATTEMPTS = 5
RETRY_PAUSE = 5.0

STATIC = {
    "welcome_study": "Привет! Я твой наставник. Начнём с раздела «Изучаю» — там собраны лекции по психологии, типы любви и глоссарий. Пока идёт обучение, нажимай «Продолжить».",
    "welcome_case": "Отлично! Теперь раздел «Приём» — здесь ты выбираешь дело, знакомишься с клиентом и собираешь улики. Нажми «Продолжить», чтобы перейти к выбору дела.",
    "choose_case": "Выбери первое дело — «Опаздывающий жених» в уровне «Новичок». Остальные дела откроются после обучения.",
    "ready_version": "Улик собрано достаточно. Нажми «Продолжить» или кнопку «Перейти к выбору версии».",
    "start_interview": "Клиент уже в кабинете. Нажми «Продолжить» или кнопку «Начать приём».",
    "no_more_clues": "Зацепок на этом шаге больше нет. Нажми «Продолжить».",
    "review": "Изучи разбор и нажми «Продолжить» или «Завершить сеанс».",
}

EVENTS = {
    "silence": "Случилось событие. Правильная реакция: «Сделать паузу и дать время».",
    "cry": "Случилось событие. Правильная реакция: «Молча предложить воду и салфетки».",
    "angry": "Случилось событие. Правильная реакция: «Признать право злиться: «Я вижу, вам больно»».",
    "panic": "Случилось событие. Правильная реакция: «Спокойно предложить подышать вместе».",
    "laugh": "Случилось событие. Правильная реакция: «Поддержать: «Иногда смех помогает снять напряжение»».",
    "distracted": "Случилось событие. Правильная реакция: «Спросить: «Это связано с тем, о чём мы говорим?»».",
    "guilt": "Случилось событие. Правильная реакция: «Ответить: «Ваше время и ваши чувства важны»».",
    "compliment": "Случилось событие. Правильная реакция: «Мягко вернуть фокус: «Расскажите, что именно вас поняло?»».",
    "distrust": "Случилось событие. Правильная реакция: «Спокойно ответить: «Важно, чтобы вам было комфортно. Что вас настораживает?»».",
    "forget": "Случилось событие. Правильная реакция: «Кратко напомнить ключевую мысль».",
    "somatic": "Случилось событие. Правильная реакция: «Предложить паузу и воду».",
    "manipulation": "Случилось событие. Правильная реакция: «Мягко вернуть границы: «Давайте вернёмся к вам»».",
}

CONGRATS = {
    "opozdavshiy": "Поздравляю! Вы раскрыли дело «Опаздывающий жених» и прошли обучение. Теперь доступны все дела, лекции и разделы!",
    "maniac": "Поздравляю! Вы раскрыли дело «Любовь-маньяк» и прошли обучение. Теперь доступны все дела, лекции и разделы!",
}

CORRECT_VERSIONS = {
    "opozdavshiy": "Правильная версия: B — «Идеализация: влюбленность в образ, а не в человека.». Нажми на неё или на «Продолжить».",
    "maniac": "Правильная версия: B — «Это любовь-мания: навязчивая зависимость, страх потери и потеря себя.». Нажми на неё или на «Продолжить».",
}

QUESTIONS = {
    "question_opozdavshiy_q2": "Правильный вопрос: «Что вы чувствуете, когда думаете о будущих буднях?». Нажми на него или на «Продолжить».",
    "question_opozdavshiy_q3": "Правильный вопрос: «Есть ли у вас сомнения в партнёре как в человеке?». Нажми на него или на «Продолжить».",
    "question_opozdavshiy_q4": "Правильный вопрос: «Как вы познакомились? Что вас зацепило?». Нажми на него или на «Продолжить».",
    "question_opozdavshiy_q5": "Правильный вопрос: «Вы говорили с партнёром о своих страхах?». Нажми на него или на «Продолжить».",
    "question_opozdavshiy_q6": "Правильный вопрос: «Как ваши друзья относятся к вашим отношениям?». Нажми на него или на «Продолжить».",
    "question_maniac_m2": "Правильный вопрос: «Что вы чувствуете при молчании?». Нажми на него или на «Продолжить».",
    "question_maniac_m3": "Правильный вопрос: «Есть ли у вас свои интересы?». Нажми на него или на «Продолжить».",
    "question_maniac_m4": "Правильный вопрос: «Вы ревнуете?». Нажми на него или на «Продолжить».",
    "question_maniac_m6": "Правильный вопрос: «Что вы чувствуете вместе?». Нажми на него или на «Продолжить».",
}


async def gen(text: str, key: str):
    path = os.path.join(OUT_DIR, f"{key}.mp3")

    # Если файл уже есть и не пустой — пропускаем
    if os.path.exists(path) and os.path.getsize(path) > 0:
        print(f"⏭  {key}.mp3 (уже есть)")
        return True

    # Если файл пустой — удаляем
    if os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            communicate = edge_tts.Communicate(
                text, VOICE, rate=RATE, pitch=PITCH,
                max_retries=3, retry_delay=2.0
            )
            await communicate.save(path)

            # Проверяем размер — если 0, считаем попытку неудачной
            if os.path.exists(path) and os.path.getsize(path) > 0:
                print(f"✅ {key}.mp3 ({os.path.getsize(path)} байт)")
                return True
            else:
                print(f"⚠️  {key}.mp3 — файл пустой, попытка {attempt}/{MAX_ATTEMPTS}")
                if os.path.exists(path):
                    try:
                        os.remove(path)
                    except OSError:
                        pass
                await asyncio.sleep(RETRY_PAUSE)

        except (NoAudioReceived, ConnectionClosedBeforeAudio) as e:
            print(f"⚠️  {key}.mp3 — попытка {attempt}/{MAX_ATTEMPTS}: {type(e).__name__}")
            if os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
            await asyncio.sleep(RETRY_PAUSE)

        except Exception as e:
            print(f"⚠️  {key}.mp3 — попытка {attempt}/{MAX_ATTEMPTS}: {e}")
            if os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
            await asyncio.sleep(RETRY_PAUSE)

    print(f"❌ Не удалось сгенерировать {key}.mp3")
    return False


async def main():
    failed = []

    # 1. Статические реплики
    for key, text in STATIC.items():
        if not await gen(text, key):
            failed.append(key)
        await asyncio.sleep(DELAY_BETWEEN)

    # 2. События
    for eid, text in EVENTS.items():
        if not await gen(text, f"event_{eid}"):
            failed.append(f"event_{eid}")
        await asyncio.sleep(DELAY_BETWEEN)

    # 3. Поздравления
    for cid, text in CONGRATS.items():
        if not await gen(text, f"congrats_{cid}"):
            failed.append(f"congrats_{cid}")
        await asyncio.sleep(DELAY_BETWEEN)

    # 4. Правильные версии
    for cid, text in CORRECT_VERSIONS.items():
        if not await gen(text, f"correct_version_{cid}"):
            failed.append(f"correct_version_{cid}")
        await asyncio.sleep(DELAY_BETWEEN)

    # 5. Правильные вопросы
    for key, text in QUESTIONS.items():
        if not await gen(text, key):
            failed.append(key)
        await asyncio.sleep(DELAY_BETWEEN)

    print("\n" + "=" * 50)
    if failed:
        print(f"Не удалось сгенерировать {len(failed)} файлов:")
        for k in failed:
            print(f"  - {k}.mp3")
        print("\nПопробуйте запустить скрипт ещё раз — повторы догенерируют недостающие.")
    else:
        print("Готово! Все файлы сгенерированы.")


if __name__ == "__main__":
    asyncio.run(main())