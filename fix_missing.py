import asyncio
import os
import edge_tts
from edge_tts.exceptions import NoAudioReceived, ConnectionClosedBeforeAudio

OUT_DIR = assetsvoicementor
os.makedirs(OUT_DIR, exist_ok=True)

# Разные голоса — если один упорно отбивает, попробуем второй
VOICES = [
    (ru-RU-SvetlanaNeural, +5%, +3Hz),
    (ru-RU-DmitryNeural, +0%, +0Hz),
    (ru-RU-DmitryNeural, -5%, -3Hz),
]

# Ключ - список вариантов текста (первый — оригинал, дальше — слегка переформулированные)
TARGETS = {
    event_silence [
        Случилось событие. Правильная реакция «Сделать паузу и дать время».,
        Случилось событие. Правильная реакция — сделать паузу и дать клиенту время.,
        Произошло событие. Правильная реакция сделать паузу и дать время.,
    ],
    event_somatic [
        Случилось событие. Правильная реакция «Предложить паузу и воду».,
        Случилось событие. Правильная реакция — предложить паузу и воду.,
        Произошло событие. Правильная реакция предложить паузу и воду.,
    ],
    congrats_opozdavshiy [
        Поздравляю! Вы раскрыли дело «Опаздывающий жених» и прошли обучение. Теперь доступны все дела, лекции и разделы!,
        Поздравляю! Дело «Опаздывающий жених» раскрыто, обучение пройдено. Теперь доступны все дела, лекции и разделы!,
        Мои поздравления! Вы прошли обучение и раскрыли дело «Опаздывающий жених». Теперь открыты все разделы.,
    ],
    question_opozdavshiy_q6 [
        Правильный вопрос «Как ваши друзья относятся к вашим отношениям». Нажми на него или на «Продолжить».,
        Правильный вопрос — как ваши друзья относятся к вашим отношениям Нажми на него или на «Продолжить».,
        Задай вопрос как друзья относятся к вашим отношениям Нажми на него или на «Продолжить».,
    ],
    question_maniac_m6 [
        Правильный вопрос «Что вы чувствуете вместе». Нажми на него или на «Продолжить».,
        Правильный вопрос — что вы чувствуете, когда вы вместе Нажми на него или на «Продолжить».,
        Задай вопрос что вы чувствуете рядом друг с другом Нажми на него или на «Продолжить».,
    ],
}

MAX_ATTEMPTS = 6
PAUSE_BEFORE_RETRY = 8.0
PAUSE_BETWEEN = 3.0


async def try_generate(text, voice, rate, pitch, key)
    path = os.path.join(OUT_DIR, f{key}.mp3)
    if os.path.exists(path)
        try
            os.remove(path)
        except OSError
            pass
    try
        communicate = edge_tts.Communicate(
            text, voice, rate=rate, pitch=pitch,
            max_retries=3, retry_delay=2.0
        )
        await communicate.save(path)
        if os.path.exists(path) and os.path.getsize(path)  0
            print(f   ✅ {key}.mp3 ({os.path.getsize(path)} байт, голос {voice}))
            return True
        else
            print(f   ⚠️  файл пустой ({voice}))
            if os.path.exists(path)
                os.remove(path)
            return False
    except (NoAudioReceived, ConnectionClosedBeforeAudio) as e
        print(f   ⚠️  {type(e).__name__} ({voice}))
        if os.path.exists(path)
            try
                os.remove(path)
            except OSError
                pass
        return False
    except Exception as e
        print(f   ⚠️  {e} ({voice}))
        if os.path.exists(path)
            try
                os.remove(path)
            except OSError
                pass
        return False


async def main()
    failed = []

    for key, text_variants in TARGETS.items()
        print(fn▶ {key}.mp3)
        success = False

        for attempt in range(1, MAX_ATTEMPTS + 1)
            voice, rate, pitch = VOICES[(attempt - 1) % len(VOICES)]
            text = text_variants[(attempt - 1) % len(text_variants)]

            print(f  попытка {attempt}{MAX_ATTEMPTS} голос {voice})
            if await try_generate(text, voice, rate, pitch, key)
                success = True
                break

            print(f  пауза {PAUSE_BEFORE_RETRY} с...)
            await asyncio.sleep(PAUSE_BEFORE_RETRY)

        if not success
            failed.append(key)

        await asyncio.sleep(PAUSE_BETWEEN)

    print(n + =  50)
    if failed
        print(fВсё ещё не удалось {len(failed)})
        for k in failed
            print(f  - {k}.mp3)
        print(nЭто не критично приложение работает и без озвучки этих реплик,)
        print(текст на экране остаётся. Можно вернуться позже или использовать другой голос.)
    else
        print(Готово! Все 5 файлов сгенерированы.)


if __name__ == __main__
    asyncio.run(main())