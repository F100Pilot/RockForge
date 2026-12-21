### New

- **Import a PSARC:** in **More ▾ → Import PSARC** (or by dropping a `.psarc` on the home page), a `.psarc` becomes a project: every chart becomes a Guitar Pro track at its hardest level, the bars stay where they played, and the tones, tone changes, lyrics, cover and song details come along. The PSARC's audio is used when vgmstream is installed (`start.bat` and the `.exe`'s extra components install it); without it the app asks for the recording.
- **Lyrics from YouTube's subtitles:** on the Lyrics page, "Search YouTube's subtitles" lists the project's video and those YouTube finds by the song's name; "Use" puts the lyrics in the editor with the subtitles' times. Beside "Detect lyrics in the recording" you can now choose the lyrics' language or leave it on "Automatic".
- **Tones heard through your game's own gear:** with Rocksmith 2014 installed, "Listen" uses the values, curves and cabinet impulse responses of each amp, pedal and rack read from your own `gears.psarc` (nothing from the game goes into RockForge). With **Wwise 2013** installed, tones are rendered by the game's own effects through your Wwise — "Listen", the score's notes, and a DI recording of your guitar played through the tone over the whole song; auto wahs follow how hard you play, the sound is stereo, and a bar shows the render's progress. Without them, a much better approximation is used.
- **Smoother score:** the heavy audio work moved off the page's thread; Settings → General (Advanced) can show the fps in the project's side panel and cap the score's frame rate.
- **3D highway:** the guitar neck stands upright behind the strings, as in Rocksmith.

### Fixes

- **Titles and lyrics with "ã", "õ" or "Í" no longer show a box in the game:** the game's font lacks those letters, so the `.psarc` writes them without the accent ("Não" → "Nao"). Rebuild the project to get it.
- **Lyric detection:** it uses the GPU again (cuDNN 8 is installed beside PyTorch), no longer fails on a song whose intro has no singing, and says the real reason when it does fail.
- **Songsterr import works again** after Songsterr started answering "Access declined" (403).
- **Projects live in `Documents\RockForge`, not Downloads**, which Windows can empty; an old folder moves by itself, and a project whose files are gone says so.
- **Charts closer to the game's own songs:** ghost notes are not scored, repeated chords are empty frames instead of "high density", taps and fingers carry their marks, wide vibrato is wider, and hand shapes and anchors end where the game's do.
- **Guitar Pro export:** a note just before a bar line is no longer written a sixteenth early, and a bend with one point at its end no longer makes the export fail.
- **Tones in "Listen":** game tones are no longer over-distorted or metallic, the Notes volume works with a tone, and every tone plays at the same loudness with its in-game Volume on top.
- A stuck project can be deleted, the PSARC import asks for the recording properly, "Buy me a coffee" and the star are back in the top bar, and Settings → Software no longer shows "to confirm" as if it were an error.

---

### Novidades

- **Importar um PSARC:** em **Mais ▾ → Importar PSARC** (ou largando um `.psarc` na página inicial), um `.psarc` passa a projeto: cada arranjo vira uma pista de Guitar Pro no nível mais difícil, os compassos ficam onde tocavam, e vêm os tons, as trocas de tom, a letra, a capa e os dados da música. O áudio do PSARC é usado quando o vgmstream está instalado (o `start.bat` e os componentes extra do `.exe` instalam-no); sem ele a app pede a gravação.
- **Letra a partir das legendas do YouTube:** na página Letra, «Procurar nas legendas do YouTube» mostra o vídeo do projeto e os que o YouTube encontra pelo nome da música; «Usar» põe a letra no editor com os tempos das legendas. Ao lado de «Detetar letra na gravação» já podes escolher o idioma da letra ou deixar «Automático».
- **Tons ouvidos com o equipamento do teu jogo:** com o Rocksmith 2014 instalado, o «Ouvir» usa os valores, as curvas e as respostas de impulso das colunas de cada amplificador, pedal e rack, lidos do teu `gears.psarc` (nada do jogo entra no RockForge). Com o **Wwise 2013** instalado, os tons passam pelos efeitos do próprio jogo através do teu Wwise — o «Ouvir», as notas da partitura e uma gravação DI da tua guitarra tocada pelo tom ao longo da música; os wah automáticos seguem a força com que tocas, o som é estéreo e uma barra mostra o progresso. Sem eles, é usada uma aproximação bem melhor.
- **Partitura mais fluida:** o trabalho pesado de áudio saiu da linha da página; em Definições → Geral (Avançado) podes ver os fps no painel lateral do projeto e limitar as imagens por segundo.
- **Pista 3D:** o braço da guitarra fica na vertical atrás das cordas, como no Rocksmith.

### Correções

- **Títulos e letras com «ã», «õ» ou «Í» já não aparecem com um quadrado no jogo:** a letra do jogo não tem esses caracteres, por isso o `.psarc` escreve-os sem acento («Não» → «Nao»). Reconstrói o projeto para a correção entrar.
- **Deteção da letra:** volta a usar a GPU (o cuDNN 8 é instalado ao lado do PyTorch), já não falha numa música com introdução sem voz e diz o motivo verdadeiro quando falha.
- **A importação do Songsterr volta a funcionar** depois de o Songsterr passar a responder «Access declined» (403).
- **Os projetos ficam em `Documentos\RockForge`, não nas Transferências**, que o Windows pode esvaziar; a pasta antiga muda-se sozinha, e um projeto sem ficheiros diz isso.
- **Arranjos mais próximos das músicas do jogo:** as notas fantasma não contam para a pontuação, os acordes repetidos são molduras vazias em vez de «alta densidade», os taps e os dedos levam as suas marcas, o vibrato largo é mais largo, e as formas de mão e as âncoras acabam onde acabam as do jogo.
- **Exportação para Guitar Pro:** uma nota mesmo antes da barra de compasso já não sai uma semicolcheia adiantada, e um bend com um só ponto no fim já não faz a exportação falhar.
- **Tons no «Ouvir»:** os tons do jogo já não soam demasiado distorcidos nem metálicos, o volume das Notas funciona com um tom, e todos os tons tocam com a mesma intensidade, com o Volume no jogo por cima.
- Um projeto preso pode ser apagado, a importação de PSARC pede a gravação como deve ser, o «Buy me a coffee» e a estrela voltaram à barra de cima, e Definições → Software já não mostra «por confirmar» como se fosse um erro.
