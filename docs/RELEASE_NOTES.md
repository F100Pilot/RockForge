## RockForge 0.12.0 beta 22

### New

- **A new look and layout.** The project opens on a centre with the cover, the next step and six equal blocks: Sync, Notes, Tones, Lyrics, Cover and Game. Each block opens a screen of its own, with the score on the left and the tools on the right, as equal buttons; only the controls of the tool you picked show. The bar at the bottom jumps from one screen to another. No feature is gone, and "Simple / Advanced" still chooses how many tools show.
- **The score and the neck always fit on the screen.** With the audio bars, the metronome or another view on, or in a low window, everything shrinks a little to fit instead of cutting the neck off. With several views on in a small window, the extra views are what goes below.
- **"Mark as synced" sits beside the tracks' names**, over the score, in Sync.
- **Automatic sync is in Simple too**, in Sync, not only in Advanced. It is still experimental: listen to the result, and one Ctrl+Z takes it all back.
- **New project, Edit info, Batch and Settings use the screen's width.** The cards sit side by side, so there is no scrolling. Long explanations show two lines and open with a click. In Settings, the Rocksmith and Wwise folders and the AppID moved from General to **Game**, and the version and the bug report to **About**.
- **Even boxes.** Boxes side by side on those pages have the same height, fields on the same row line up, and on the tone cards the volume and the listen button sit on the same line from card to card.
- **Standard tones with "Listen".** A song with no tones of your own shows, in Tones, the ones the game will use, with the listen button.
- **3D highway only.** In View, "3D highway only" hides the score and the neck, and the highway takes all of the space. Pick a tool that needs the score and it shows again while you use it.
- **Lighter 3D highway.** It draws the notes together (less than half the draw calls per picture), asks for the laptop's faster graphics card, works out the glow at half the resolution and, when paused, costs nothing. Strings at rest no longer glow.
- **Lighter score.** Only the part of the song on the screen is drawn, not the whole song. Playing, scrolling, switching tracks and every correction cost less, and a project opens faster. The look and the tools are the same.
- **Measure performance**, in Settings → General: plays the open project's music for a few seconds in each configuration and gives a summary to copy. Nothing is sent.
- **Louder metronome.** The click is much louder at the same position, and its volume now goes twice as far, without breaking up.
- **One player on every screen**, with three menus: Loop, Sound and View. The switches that were under the score (fretboard, 3D highway, audio bars, legend, play along) moved to View.
- **"Apply and rebuild" is now called "Build"** and shows how many changes are waiting. When the build ends, you are back on the screen you were on.
- **The project's centre shows the guitar's neck while you listen to the song.** The play button there only had the time bar. Now there is a neck over it drawn like a real one (wood, frets, inlays), with the notes lighting up, the string vibrating and a ring announcing the next note.
- **Reduce effects**, in Settings → General → Appearance, takes away the transparencies and the glow.
- **Only the strings about to be played stand out.** On the fretboard and the 3D highway, the strings with notes in the next second and a half (or still ringing) are clearly visible and the others almost transparent, as in Rocksmith.
- **Arpeggios show the chord they make up.** When the single notes are a chord played one string at a time, its shape and name appear very faintly under them, on the fretboard and the 3D highway, and the name on the score too. RockForge finds them even when the tab does not mark them, with the notes one or two at a time; compared with 616 of the game's official charts, it finds about 8 in 10 of those marked there and also shows others that are not.
- **Those arpeggios go to the game too.** On a rebuild, the chord's shape now goes into the `.psarc` (and the DLC Builder project) even with no let ring in the tab; before, only those that had it went. The notes do not change. If a song does not come out well, turn off "Arpeggios in the game" in Game → Options.

### Fixes

- **"Mark as synced" always counts the first time.** After typing the Start or another value, the first click was lost.
- **Slides shown on strings that have none.** When a whole chord slid into one that does not use every string, the string left out "slid" to the next note on it, even bars later. Now a slide only goes to the note that comes right after it, with no rest between, and an open string never slides. It applies to projects built from now on: on one you already have, press Build.
- **The orange line that marks the end of each lyric line** no longer loses its colour while the music plays.
- **3D highway stutters while playing.** The graphics card had to prepare the effects in the middle of the song, because they were thrown away and made again. They are now ready when the highway opens.
- **The default tone goes through Wwise too.** A track with no tones of your own played with the plain voice; now you hear the standard tone it carries in the game, through Wwise if you have it. A bass in a project with only guitar tones is heard with the standard bass tone, as it is built.
- **3D highway in low, wide panels.** The stage no longer shows green corners, and the neck is drawn larger.
- **The BPM field can be typed into.** In Sync → BPM each key was applied at once: typing "94", the "9" became 25 and the rest was lost. Now the value is applied when you press Enter or leave the field.
- **Notices with a long file path no longer run off the screen.**

---

## RockForge 0.12.0 beta 22

### Novidades

- **Aspeto e organização novos.** O projeto abre num centro com a capa, o próximo passo e seis blocos iguais: Sincronizar, Notas, Tons, Letra, Capa e Jogo. Cada bloco abre um ecrã só dele, com a partitura à esquerda e as ferramentas à direita, em botões iguais; só se veem os controlos da ferramenta escolhida. A barra de baixo salta de um ecrã para outro. Nenhuma função desapareceu, e «Simples / Avançado» continua a escolher quantas ferramentas aparecem.
- **A partitura e o braço cabem sempre no ecrã.** Ao ligar as barras de áudio, o metrónomo ou outra vista, ou com uma janela baixa, tudo encolhe um pouco para caber, em vez de o braço ficar cortado. Se ligares várias vistas numa janela pequena, são as vistas extra que ficam para baixo.
- **«Marcar como sincronizada» está ao lado do nome das pistas**, por cima da partitura, em Sincronizar.
- **A sincronização automática está também no modo Simples**, em Sincronizar, e não só no Avançado. Continua experimental: ouve o resultado, e um Ctrl+Z desfaz tudo.
- **Novo projeto, Editar info, Lote e Definições usam a largura do ecrã.** Os cartões ficam lado a lado, para não teres de rolar. As explicações compridas mostram duas linhas e abrem com um clique. Nas Definições, as pastas do Rocksmith e do Wwise e o AppID passaram de Geral para **Jogo**, e a versão e o relatório de erros para **Sobre**.
- **Caixas uniformes.** As caixas lado a lado nessas páginas têm a mesma altura, os campos da mesma linha ficam alinhados, e nos cartões dos tons o volume e o botão de ouvir ficam na mesma linha de cartão para cartão.
- **Tons standard com «Ouvir».** Uma música sem tons teus mostra em Tons os que o jogo vai usar, com o botão de ouvir.
- **Só a pista 3D.** Em Vista, «Só a pista 3D» esconde a partitura e o braço, e a pista ocupa o espaço todo. Se escolheres uma ferramenta que precisa da partitura, ela volta a aparecer enquanto a usas.
- **Pista 3D mais leve.** Desenha as notas em conjunto (menos de metade das ordens por imagem), pede a placa gráfica mais rápida do portátil, calcula o brilho a metade da resolução e, em pausa, não gasta nada. As cordas paradas deixam de brilhar.
- **Partitura mais leve.** Só se desenha a parte da música que está no ecrã, e não a música inteira. Tocar, rolar, mudar de pista e cada correção gastam menos, e um projeto abre mais depressa. O aspeto e as ferramentas são os mesmos.
- **Medir desempenho**, em Definições → Geral: toca a música do projeto aberto uns segundos em cada configuração e dá um resumo para copiar. Nada é enviado.
- **Metrónomo mais forte.** O clique soa bem mais alto na mesma posição, e o volume vai agora até ao dobro, sem distorcer.
- **Um leitor igual em todos os ecrãs**, com três menus: Trecho, Som e Vista. Os interruptores que estavam por baixo da partitura (braço, pista 3D, barras de áudio, legenda, tocar) passaram para Vista.
- **«Aplicar e reconstruir» chama-se agora «Construir»** e mostra quantas alterações estão por construir. Quando a construção acaba, voltas ao ecrã onde estavas.
- **O centro do projeto mostra o braço da guitarra enquanto ouves a música.** O play que lá estava só tinha a barra do tempo. Agora tem por cima um braço desenhado como um a sério (madeira, trastes, marcas), com as notas a acender, a corda a vibrar e um anel a anunciar a nota seguinte.
- **Reduzir efeitos**, em Definições → Geral → Aspeto, tira as transparências e os brilhos.
- **Só se destacam as cordas que vão ser tocadas.** No braço e na pista 3D, as cordas com notas no próximo segundo e meio (ou que ainda soam) ficam bem visíveis e as outras quase transparentes, como no Rocksmith.
- **Os arpejos mostram o acorde que formam.** Quando as notas soltas são um acorde tocado corda a corda, a forma e o nome aparecem muito leves por baixo delas, no braço e na pista 3D, e o nome também na partitura. O RockForge encontra-os mesmo que a tab não os marque, com as notas uma a uma ou duas ao mesmo tempo; comparado com 616 pistas oficiais do jogo, encontra cerca de 8 em cada 10 dos que lá estão marcados e mostra também outros que não estão.
- **Esses arpejos também vão para o jogo.** Ao reconstruir, a forma do acorde passa a ir no `.psarc` (e no projeto para o DLC Builder) mesmo sem let ring na tab; antes só iam os que o tinham. As notas não mudam. Se numa música não ficar bem, desliga "Arpejos no jogo" em Jogo → Opções.

### Correções

- **"Marcar como sincronizada" conta sempre à primeira.** Depois de escreveres o Início ou outro valor, o primeiro clique perdia-se.
- **Slides que apareciam em cordas onde não existem.** Quando um acorde inteiro desliza para outro que não usa todas as cordas, a corda que ficava de fora «deslizava» até à nota seguinte dessa corda, mesmo que fosse compassos depois. Agora só desliza até à nota que vem logo a seguir, sem pausa pelo meio, e uma corda solta nunca desliza. Vale para os projetos construídos a partir daqui: num que já tenhas, carrega em Construir.
- **O traço laranja que marca o fim de cada verso** já não perde a cor quando a música toca.
- **Soluços da pista 3D ao tocar.** A placa gráfica tinha de preparar os efeitos a meio da música, porque eram apagados e refeitos. Agora ficam prontos ao abrir a pista.
- **Tom por defeito também pelo Wwise.** Uma pista sem tons teus tocava com a voz simples; agora ouve-se com o tom standard que leva no jogo, pelo Wwise se o tiveres. Um baixo só com tons de guitarra no projeto ouve-se com o tom standard do baixo, como é construído.
- **Pista 3D em painéis baixos e largos.** O palco já não mostra cantos verdes, e o braço aparece maior.
- **O campo BPM já se deixa escrever.** Em Sincronizar → BPM, cada tecla era aplicada logo: ao escrever «94», o «9» passava a 25 e o resto perdia-se. Agora o valor é aplicado quando carregas em Enter ou sais do campo.
- **Os avisos com um caminho de ficheiro comprido já não saem do ecrã.**
