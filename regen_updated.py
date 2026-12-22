import asyncio
import os
import edge_tts
from edge_tts.exceptions import NoAudioReceived, ConnectionClosedBeforeAudio

OUT_DIR = "assets/voice/mentor"
os.makedirs(OUT_DIR, exist_ok=True)

VOICE = "ru-RU-SvetlanaNeural"
RATE = "+5%"
PITCH = "+3Hz"

MAX_ATTEMPTS = 6
PAUSE_BEFORE_RETRY = 6.0
PAUSE_BETWEEN = 2.5

# Только те файлы, чей текст изменился, плюс first_event (если ещё нет)
TARGETS = {
    "start_interview": "Клиент уже в кабинете. Нажми «Начать приём».",
    "ready_version": "Улик собрано достаточно. Нажми кнопку «Перейти к выбору версии».",
    "review": "Изучи разбор и нажми «Завершить сеанс».",
    "correct_version_opozdavshiy": "Правильная версия: B — «Идеализация: влюбленность в образ, а не в человека.». Нажми на неё.",
    "correct_version_maniac": "Правильная версия: B — «Это любовь-мания: навязчивая зависимость, страх потери и потеря себя.». Нажми на неё.",
    "first_clue": "Отлично, первая улика! Улики — это ключевые фразы клиента, которые указывают на психологическую проблему. Они закрывают сферы в карте 6 сфер. Нажми «Продолжить».",
    "first_empty": "Это пустой вопрос — он не даёт улику и не закрывает сферы. Лучше спрашивать про чувства и реакции клиента, а не про факты. Нажми «Продолжить».",
    "multi_clues": "Улики бывают разные: одни указывают на эмоции, другие — на поведение, отношения или защиту. Смотри на карту 6 сфер — она подсказывает, каких сфер ещё не хватает. Нажми «Продолжить».",
    "first_event": "Случайное событие — это проверка эмпатии. Правильная реакция повышает доверие, неправильная — снижает. Нажми на правильную реакцию ниже.",
    "question_opozdavshiy_q2": "Правильный вопрос: «Что вы чувствуете, когда думаете о будущих буднях?». Нажми на него.",
    "question_opozdavshiy_q3": "Правильный вопрос: «Есть ли у вас сомнения в партнёре как в человеке?». Нажми на него.",
    "question_opozdavshiy_q4": "Правильный вопрос: «Как вы познакомились? Что вас зацепило?». Нажми на него.",
    "question_opozdavshiy_q5": "Правильный вопрос: «Вы говорили с партнёром о своих страхах?». Нажми на него.",
    "question_opozdavshiy_q6": "Правильный вопрос: «Как ваши друзья относятся к вашим отношениям?». Нажми на него.",
    "question_maniac_m2": "Правильный вопрос: «Что вы чувствуете при молчании?». Нажми на него.",
    "question_maniac_m3": "Правильный вопрос: «Есть ли у вас свои интересы?». Нажми на него.",
    "question_maniac_m4": "Правильный вопрос: «Вы ревнуете?». Нажми на него.",
    "question_maniac_m6": "Правильный вопрос: «Что вы чувствуете вместе?». Нажми на него.",
}


async def gen(text, key):
    path = os.path.join(OUT_DIR, f"{key}.mp3")
    # Всегда перегенерируем — текст изменился
    if os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass

    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            comm = edge_tts.Communicate(
                text, VOICE, rate=RATE, pitch=PITCH,
                max_retries=3, retry_delay=2.0
            )
            await comm.save(path)

            if os.path.exists(path) and os.path.getsize(path) > 0:
                print(f"✅ {key}.mp3 ({os.path.getsize(path)} байт)")
                return True
            else:
                print(f"⚠️  {key}.mp3 пустой, попытка {attempt}/{MAX_ATTEMPTS}")
                if os.path.exists(path):
                    try: os.remove(path)
                    except OSError: pass
                await asyncio.sleep(PAUSE_BEFORE_RETRY)

        except (NoAudioReceived, ConnectionClosedBeforeAudio) as e:
            print(f"⚠️  {key}.mp3 — попытка {attempt}/{MAX_ATTEMPTS}: {type(e).__name__}")
            if os.path.exists(path):
                try: os.remove(path)
                except OSError: pass
            await asyncio.sleep(PAUSE_BEFORE_RETRY)

        except Exception as e:
            print(f"⚠️  {key}.mp3 — попытка {attempt}/{MAX_ATTEMPTS}: {e}")
            if os.path.exists(path):
                try: os.remove(path)
                except OSError: pass
            await asyncio.sleep(PAUSE_BEFORE_RETRY)

    print(f"❌ Не удалось: {key}.mp3")
    return False


async def main():
    failed = []
    for key, text in TARGETS.items():
        if not await gen(text, key):
            failed.append(key)
        await asyncio.sleep(PAUSE_BETWEEN)

    print("\n" + "=" * 50)
    if failed:
        print(f"Не удалось: {len(failed)}")
        for k in failed:
            print(f"  - {k}.mp3")
        print("\nЕсли что-то не сгенерировалось — старый файл пропал, поэтому")
        print("для этих реплик озвучки не будет (текст на экране остаётся).")
        print("Можно запустить скрипт ещё раз через 15–30 минут — догенерирует.")
    else:
        print("Готово! Все 18 файлов обновлены.")


if __name__ == "__main__":
    asyncio.run(main())