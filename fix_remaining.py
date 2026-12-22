import asyncio
import os
import edge_tts
from edge_tts.exceptions import NoAudioReceived, ConnectionClosedBeforeAudio

OUT_DIR = "assets/voice/mentor"
os.makedirs(OUT_DIR, exist_ok=True)

# Только женский голос
VOICE = "ru-RU-SvetlanaNeural"
RATE = "+5%"
PITCH = "+3Hz"

PAUSE_BETWEEN = 3.0
PAUSE_BEFORE_RETRY = 8.0
MAX_ATTEMPTS = 6

# Ключ -> список вариантов текста (первый — оригинал, дальше — короче/без ёлочек)
TARGETS = {
    "ready_version": [
        "Улик собрано достаточно. Нажми кнопку «Перейти к выбору версии».",
        "Улик собрано достаточно. Нажми кнопку перейти к выбору версии.",
        "Улик достаточно. Переходи к выбору версии.",
    ],
    "review": [
        "Изучи разбор и нажми «Завершить сеанс».",
        "Изучи разбор и нажми Завершить сеанс.",
        "Изучи разбор и заверши сеанс.",
    ],
    "correct_version_opozdavshiy": [
        "Правильная версия: B — «Идеализация: влюбленность в образ, а не в человека.». Нажми на неё.",
        "Правильная версия Б: идеализация, влюблённость в образ, а не в человека. Нажми на неё.",
        "Верная версия: идеализация. Влюблённость в образ, а не в человека. Нажми на неё.",
    ],
    "first_clue": [
        "Отлично, первая улика! Улики — это ключевые фразы клиента, которые указывают на психологическую проблему. Они закрывают сферы в карте 6 сфер. Нажми «Продолжить».",
        "Отлично, первая улика! Улики закрывают сферы в карте шести сфер. Нажми Продолжить.",
        "Первая улика! Улики закрывают сферы в карте шести сфер. Нажми Продолжить.",
    ],
    "first_event": [
        "Случайное событие — это проверка эмпатии. Правильная реакция повышает доверие, неправильная — снижает. Нажми на правильную реакцию ниже.",
        "Случайное событие — проверка эмпатии. Правильная реакция повышает доверие. Нажми на правильную реакцию ниже.",
        "Случайное событие. Правильная реакция повышает доверие. Нажми на правильную реакцию ниже.",
    ],
}


async def try_generate(text, key):
    path = os.path.join(OUT_DIR, f"{key}.mp3")
    if os.path.exists(path):
        try: os.remove(path)
        except OSError: pass
    try:
        comm = edge_tts.Communicate(
            text, VOICE, rate=RATE, pitch=PITCH,
            max_retries=3, retry_delay=2.0
        )
        await comm.save(path)
        if os.path.exists(path) and os.path.getsize(path) > 0:
            print(f"   ✅ {key}.mp3 ({os.path.getsize(path)} байт)")
            return True
        else:
            print(f"   ⚠️  {key}.mp3 пустой")
            if os.path.exists(path):
                try: os.remove(path)
                except OSError: pass
            return False
    except (NoAudioReceived, ConnectionClosedBeforeAudio) as e:
        print(f"   ⚠️  {key}.mp3: {type(e).__name__}")
        if os.path.exists(path):
            try: os.remove(path)
            except OSError: pass
        return False
    except Exception as e:
        print(f"   ⚠️  {key}.mp3: {e}")
        if os.path.exists(path):
            try: os.remove(path)
            except OSError: pass
        return False


async def main():
    failed = []

    for key, variants in TARGETS.items():
        print(f"\n▶ {key}.mp3")
        success = False

        for attempt in range(1, MAX_ATTEMPTS + 1):
            text = variants[(attempt - 1) % len(variants)]
            print(f"  попытка {attempt}/{MAX_ATTEMPTS}")
            if await try_generate(text, key):
                success = True
                break
            print(f"  пауза {PAUSE_BEFORE_RETRY} с...")
            await asyncio.sleep(PAUSE_BEFORE_RETRY)

        if not success:
            failed.append(key)

        await asyncio.sleep(PAUSE_BETWEEN)

    print("\n" + "=" * 50)
    if failed:
        print(f"Не удалось: {len(failed)}")
        for k in failed:
            print(f"  - {k}.mp3")
        print("\nПриложение работает и без них: на этих шагах наставник промолчит,")
        print("текст подсказки останется на экране.")
        print("Можно повторить запуск через 20–30 минут — сервис обычно освобождается.")
    else:
        print("Готово! Все 5 файлов сгенерированы.")


if __name__ == "__main__":
    asyncio.run(main())