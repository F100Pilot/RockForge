### New

- **Songsterr's check in a window:** when Songsterr asks for a check that you are a person (importing a tab or looking up the videos' times), a Songsterr window opens; you pass the check there and the import carries on by itself through that window, which closes at the end. `start.bat` now installs pywebview for it (the `.exe` already has it).
- **Quintuplets and septuplets in tab PDFs:** importing an editor's PDF (MuseScore), the notes under a bracketed "5" or "7" now get their exact rhythm (5 or 7 in the time of 4), like triplets; before, that bar's rhythm was estimated.
- **Tuplets in tab pictures:** importing a screenshot or photo of a tab with rhythm, the tuplet's number (3, 5, 6 or 7) in a bracket or under its notes' beam is now read, and the bar gets its exact rhythm. In PDFs, a tuplet of beamed notes with its number and no bracket (as MuseScore prints it) too.
- **Sections in tab pictures:** importing a screenshot of a tab, the section names over the staff with a word such as Intro, Verse, Chorus, Solo or Outro are now read and become sections.
- **rit. / accel. in tab PDFs:** importing an editor's PDF, a "rit.", "rall." or "accel." above the tab now changes the tempo little by little, a step on each beat, to the tempo printed next (without one, to 75 % or 133 %); "a tempo" goes back to the one before. The chart follows that tempo.
- **Guitar Pro chord names in the game:** a chord named in the Guitar Pro file ("Am", "G/B", "C#m7b5" — the symbol above the tab, also in converted PDFs) now has that name in Rocksmith and on the 3D highway, instead of a name worked out from its notes. Chords without one keep the worked-out name.
- **Chord names in the Guitar Pro export:** the Guitar Pro file exported from an arrangement now has each chord's name over its beat, with a diagram of the frets played — the name the chord has in the game (the original file's, or the one worked out from its notes).

### Fixes

- **Songsterr "challenge_required" (429):** when Songsterr asks for a check that you are a person, the message now says what it is, at which address, and what to do — wait a few minutes or export the .gp file on Songsterr and load it here — instead of only "Songsterr refused (429): challenge_required". The request is also asked once more another way.

---

### Novidades

- **Verificação do Songsterr numa janela:** quando o Songsterr pede uma verificação de que és uma pessoa (ao importar uma tab ou ao procurar os tempos dos vídeos), abre-se uma janela do Songsterr; fazes lá a verificação e a importação continua sozinha por essa janela, que fecha no fim. O `start.bat` passa a instalar o pywebview para isso (o `.exe` já o tem).
- **Quintinas e septinas em PDFs de tabs:** ao importar um PDF de um editor (MuseScore), as notas por baixo de um "5" ou "7" com parêntese recto passam a ter o ritmo exato (5 ou 7 no tempo de 4), como as tercinas; antes, o ritmo desse compasso era estimado.
- **Quiálteras em imagens de tabs:** ao importar um print ou uma foto de uma tab com ritmo, o número da quiáltera (3, 5, 6 ou 7) num parêntese recto ou por baixo da barra das suas notas passa a ser lido, e o compasso fica com o ritmo exato. Nos PDFs, uma quiáltera de notas unidas por uma barra com o número sem parêntese (como o MuseScore a imprime) também.
- **Secções em imagens de tabs:** ao importar um print de uma tab, os nomes das secções por cima da pauta com uma palavra como Intro, Verse, Chorus, Solo ou Outro passam a ser lidos e ficam como secções.
- **rit. / accel. em PDFs de tabs:** ao importar um PDF de um editor, um "rit.", "rall." ou "accel." por cima da tab passa a mudar o andamento aos poucos, um pouco em cada tempo, até ao andamento escrito a seguir (sem ele, até 75 % ou 133 %); "a tempo" volta ao de antes. O chart segue esse andamento.
- **Nomes dos acordes do Guitar Pro no jogo:** um acorde com nome no ficheiro Guitar Pro ("Am", "G/B", "C#m7b5" — o símbolo por cima da tab, também nos PDFs convertidos) passa a ter esse nome no Rocksmith e na pista 3D, em vez de um nome calculado pelas notas. Os acordes sem nome continuam com o calculado.
- **Nomes dos acordes na exportação para Guitar Pro:** o ficheiro Guitar Pro exportado de um arranjo passa a ter o nome de cada acorde por cima do seu tempo, com o diagrama das casas tocadas — o nome que o acorde tem no jogo (o do ficheiro original, ou o calculado pelas notas).

### Correções

- **Songsterr "challenge_required" (429):** quando o Songsterr pede uma verificação de que és uma pessoa, a mensagem passa a dizer o que é, em que endereço, e o que fazer — esperar uns minutos ou exportar o ficheiro .gp no Songsterr e carregá-lo aqui —, em vez de só "Songsterr refused (429): challenge_required". O pedido também é repetido uma vez de outra forma.
