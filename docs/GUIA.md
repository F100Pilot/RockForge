**English:** [GUIDE.en.md](GUIDE.en.md)

# Guia do utilizador

Como usar o RockForge, do ficheiro da música até tocá-la no Rocksmith 2014. Para instalar,
vê a [página inicial](../README.pt.md#começar) (em detalhe: [TECNICO.md](TECNICO.md)). Cada ferramenta da aplicação tem também um **ⓘ** com a sua
explicação curta; este guia junta tudo pela ordem em que se trabalha. Para ver primeiro como
se faz, vê o **[vídeo tutorial](media/tutorial-pt.mp4)** (9 min, com legendas e capítulos).

**Conteúdo**

1. [O caminho em resumo](#1-o-caminho-em-resumo)
2. [Antes de começar](#2-antes-de-começar)
3. [A página inicial](#3-a-página-inicial)
4. [Criar um projeto (Novo projeto)](#4-criar-um-projeto-novo-projeto)
5. [A página do projeto](#5-a-página-do-projeto)
6. [Sincronizar as notas com a gravação](#6-sincronizar-as-notas-com-a-gravação)
7. [Editar notas e secções](#7-editar-notas-e-secções)
8. [Tons](#8-tons)
9. [Letra](#9-letra)
10. [Capa e informação da música](#10-capa-e-informação-da-música)
11. [Verificar, instalar no jogo e exportar](#11-verificar-instalar-no-jogo-e-exportar)
12. [Um álbum de uma vez (Lote)](#12-um-álbum-de-uma-vez-lote)
13. [Definições](#13-definições)
14. [Atalhos de teclado](#14-atalhos-de-teclado)
15. [Problemas comuns](#15-problemas-comuns)

---

## 1. O caminho em resumo

1. **Novo projeto**: escolhe o ficheiro da música (Guitar Pro, PDF/imagem da tab, ou um link
   do Songsterr) e a gravação, e atribui as pistas Lead/Rhythm.
2. **Sincronizar**: ouve a gravação com as notas por cima e acerta a sincronização (o caminho mais
   rápido está em [A forma mais eficaz](#a-forma-mais-eficaz)). Quando bater certo, marca cada
   pista como sincronizada.
3. **Tons**, **Letra**, **Capa**: o que quiseres acrescentar (nada disto é obrigatório).
4. **Construir** sempre que mudares algo — só a reconstrução grava as mudanças no
   PSARC.
5. **Jogo**: confirma o "Antes de usar", carrega em **Instalar no jogo** (ou descarrega o
   PSARC) e toca.

Nada é inventado em silêncio: o que a aplicação não sabe ou não consegue fazer aparece como
aviso.

## 2. Antes de começar

- **Arrancar:** no Windows, `start.bat` (atualiza, instala o que falta e abre a página), ou o
  `rockforge.exe`, que abre numa janela própria.
- **O que está instalado:** ⚙️ **Definições → Software** mostra cada ferramenta externa, se está
  instalada e o que perdes sem ela. Só o **ffmpeg** é obrigatório. Para um **PSARC jogável** é
  preciso o **Wwise** (sem ele sai só o bundle para o DLC Builder); para separar instrumentos,
  detetar tom ou letra e usar "Corrigir daqui", o extra de ML.
- **Com o `rockforge.exe`:** os **componentes extra** (análise de áudio, deteção de tom e de
  letra, PDF e YouTube) instala-os a aplicação: o instalador oferece-os (marcados), ou carrega em
  **Instalar agora** na página inicial, ou em ⚙️ **Definições → Software → Instalar componentes
  extra**. O RockForge descarrega um Python 3.11 só seu com esses pacotes para os dados locais da
  tua conta (cerca de 1 GB, ou 3 GB com uma GPU NVIDIA) e passa a usá-lo sozinho; desinstalar o
  RockForge apaga-o. O **Wwise** não pode vir assim (a licença não o permite): instala o
  **2023.1** pelo Audiokinetic Launcher (o 2024/2025 não serve) e o RockForge encontra-o em
  qualquer disco — ou indica-o em ⚙️ **Definições → Jogo → Pasta do Wwise**. Em **Definições →
  Software** vês que Wwise encontrou e, se não servir, porquê.
- **Para a música aparecer no jogo:** o Rocksmith precisa do **patch de CDLC**
  (`D3DX9_42.dll` na pasta do jogo). Indica a pasta do jogo em ⚙️ **Definições → Jogo →
  Pasta do Rocksmith 2014** para a aplicação o confirmar e para "Instalar no jogo" funcionar.
- **Idioma:** PT/EN no topo da página inicial, ou em Definições → Geral.
- **Fechar:** fechar a janela/separador desliga o RockForge. Se houver uma construção a meio,
  espera que termine.

## 3. A página inicial

- Na primeira vez, o cartão **Bem-vindo ao RockForge** dá duas entradas: **Abrir o projeto de
  exemplo** (uma música inventada, com o tutorial deste guia — [secção 6](#tutorial-sincronizar-o-projeto-de-exemplo))
  ou **Novo projeto**. **Não mostrar outra vez** tira-o.
- Cada **projeto** é um cartão com capa, título, artista e o que falta: o mesmo **próximo
  passo** da barra do projeto ("Próximo: sincronizar", "Próximo: tons (opcional)"…), "Pronto a
  jogar", ou o problema que impede o jogo de a ler (p. ex. "PSARC sem som").
- Filtros (**Todos / Prontos / Em curso / Com erro**) e uma caixa de pesquisa.
- O primeiro cartão aceita um ficheiro Guitar Pro arrastado: abre o assistente já com ele.
- No topo: **Novo projeto**, **Mais ▾** (**Importar projeto**, **Importar PSARC**, **Lote (álbum)**, **PSARC a partir de
  XML**, **Projeto de exemplo**, **Paga-me um café** e **Dar uma estrela no GitHub**), o idioma e ⚙️ **Definições**.
- Por cima dos projetos, quando se aplica: há **uma versão nova** do RockForge (**Descarregar**
  abre a página da Release; **Mais tarde** esconde o aviso até à seguinte), faltam os
  **componentes extra** (`.exe`; **Instalar agora** / **Agora não**), ou falta o **Wwise** e o
  `.psarc` sairia sem som (`.exe`; **Descarregar o Wwise** / **Ocultar**). Quem usa o
  `start.bat` com o git nunca vê o aviso de versão: atualiza-se sozinho a cada arranque.
- **Depois de uma atualização**, o primeiro aviso lista **tudo o que mudou** desde a versão que
  usaste da última vez (as mesmas entradas das notas de cada versão), até carregares em
  **Percebido**. Em Definições → Sobre → Sobre o RockForge, **Novidades desta versão** mostra-as
  de novo.
- Depois de construíres o primeiro projeto (nunca no primeiro dia), aparece uma vez um pedido
  discreto de **uma estrela no GitHub**, só quando não há outro aviso: **Dar uma estrela**,
  **Agora não** (pergunta mais uma vez, 30 dias depois) ou **Não perguntar mais**. A escolha
  fica neste browser; o RockForge não envia nada nem sabe se deste a estrela.

## 4. Criar um projeto (Novo projeto)

Quatro passos; a barra da esquerda mostra onde estás e deixa voltar atrás.

### Passo 1 — Ficheiro

Uma de três origens:

- **Ficheiro Guitar Pro**: GP3, GP4, GP5 ou GP7/GP8 (`.gp`). As notas, trastes, técnicas,
  tempo, compassos e secções vêm exatamente do ficheiro. Só o GP6 (`.gpx`) não é lido —
  exporta-o como GP5 ou GP7 no Guitar Pro/TuxGuitar. Duas coisas que o Guitar Pro não diz
  como o Rocksmith e que o RockForge traduz: um **slide legato** fica uma nota ligada à
  seguinte (sem nova palhetada; um arco na partitura), e um acorde tocado nota a
  nota ou duas a duas (três cordas ou mais, numa só posição da mão), com ou sem **let ring**,
  fica um **arpejo** (o jogo mostra a forma por cima; uma chaveta "arpejo …" na partitura). Para
  levar só os que têm let ring, desliga **Arpejos no jogo** em Jogo → Opções.
- **PDF ou imagem da tablatura** (PNG, JPEG, WebP): é convertida num GP5 pelo conversor do
  PDF-to-GP5. Vários ficheiros = uma pista cada, pela ordem (até 7). A leitura de imagens (OCR)
  é experimental: confere as notas e o ritmo na partitura depois de criar — os avisos indicam os
  compassos com o ritmo estimado pelo espaçamento, que são os primeiros a conferir. Depois de
  criar, esses compassos aparecem por cima da partitura de cada pista ("Ritmo estimado pelo
  espaçamento"), e um clique leva o cursor a esse compasso; um compasso repetido aparece uma vez
  por cada vez que toca.
- **Link do Songsterr** ("… ou importa a tab do Songsterr"): descarrega a tab e cria um GP5 com
  ela, letra incluída quando a tab a tem. As pistas de bateria e as notas de ornamento ficam de
  fora (a aplicação diz quantas). Só tabs publicadas. Se o Songsterr pedir uma verificação de
  que és uma pessoa, abre-se uma janela do Songsterr: faz lá a verificação e a importação continua
  sozinha por essa janela, que fecha no fim (precisa do pywebview: vem com o `.exe` e o
  `start.bat` instala-o).

Carrega em **Seguinte** para ver as pistas.

### Passo 2 — Pistas

Atribui uma pista do ficheiro a cada arranjo: **Lead**, **Rhythm**, **Combo**, e, se quiseres,
**Lead alternativo** / **Rhythm alternativo** (no jogo aparecem como LEAD 2 / RHYTHM 2). Basta
um. Deixa vazios os que a música não tem.

**Juntar duas pistas num só arranjo**: quando o ficheiro dividiu uma parte em duas pistas (o
Songsterr faz isto muitas vezes com um só guitarrista), escolhe a segunda em **Juntar a pista** e o
arranjo onde ela entra em **ao arranjo** — as notas das duas ficam num só gráfico. As duas pistas
têm de ter a mesma afinação e o mesmo capo (senão a mesma casa soaria outra nota, e a junção não
é feita, com um aviso a dizê-lo); onde as duas tocam a mesma corda ao mesmo tempo, fica a nota do
arranjo, e o aviso conta quantas ficaram de fora.

Por baixo aparece uma grelha com os compassos da música: **escolhe os compassos** cujas notas
entram. Com **Só nos compassos onde o arranjo não tem notas** (ligado por defeito), o arranjo só
recebe notas onde está calado — por exemplo, um LEAD com poucas notas fica com as partes do RHYTHM
nos compassos em que o LEAD não toca, e o que o LEAD já toca não muda. Clica num compasso para o
incluir ou tirar, arrasta por cima de vários, ou Shift+clique para um intervalo; **Todos** e
**Nenhum** fazem o óbvio. Verde entra; contorno verde a outra pista tem notas mas não entra;
riscado o arranjo já toca ali; apagado a outra pista não tem notas. É experimental: confere o
resultado na partitura. Muda-se depois em **Editar info**.

**Pista Bass** recebe uma pista de baixo de 4 ou 5 cordas do ficheiro (as de guitarra não as
mostram). O baixo do Rocksmith tem quatro cordas, por isso um baixo de 5 é dobrado nas quatro
cordas que perdem menos notas — B E A D quando a parte nunca toca o Sol agudo — e os avisos dizem
que cordas ficaram e quantas notas ficaram de fora. Uma afinação mais de 4 meios-tons abaixo da
standard (B standard, por exemplo) é escrita uma oitava acima com a referência a 220 Hz, como faz
o DLC Builder, para o jogo detetar as notas; a partitura e a reprodução do RockForge continuam a
soar a altura real. Para escrever o baixo assim noutra afinação (Drop C, D standard…), ou para
nunca o fazer, escolhe em **Editar info** → **Referência de afinação do baixo**: **A220 (afinação
grave)**, **A440 (padrão)** ou **Automático** (A220 só abaixo de −4 meios-tons). Em A220, afina o
baixo no jogo com a referência a 220 Hz. Um baixo de 6 cordas faz-se como guitarra.

### Passo 3 — Gravação

- **A gravação** (o áudio da música). Se o ficheiro for um Guitar Pro 8 com o áudio lá dentro,
  "Usar o áudio que vem dentro do ficheiro GP" fica marcado — é a opção mais precisa, porque é
  o áudio com que o ficheiro foi sincronizado.
- **Não tens o áudio?** Cola o link de um vídeo do YouTube e carrega em **Descarregar o áudio**.
  Se o YouTube recusar, ver [Problemas comuns](#15-problemas-comuns). (Uso pessoal: descarregar
  vai contra os termos do YouTube.)
- **Início da música na gravação (s)**: o segundo em que se ouve a 1ª nota. Um valor aproximado
  chega — afina-se depois na partitura. Num GP8 sincronizado e no Songsterr vem preenchido.
- **Silêncio inicial (s)**: segundos de silêncio extra antes da música no jogo. 0 = nenhum.
- **Com que gravação vais tocar esta tab?** (só depois de importar do Songsterr no passo 1):
  decide de onde vem o tempo de cada compasso, e cada opção só bate com a sua gravação.
  - **A gravação do Songsterr (o MP3 dele) ou outra que siga a tab**: as notas seguem o
    andamento da própria tab, compasso a compasso e com as casas decimais, como no leitor do
    Songsterr. É a escolha para o MP3 do Songsterr e para as tabs que a IA do Songsterr fez a
    partir da gravação. Carrega o teu ficheiro e põe o **Início** onde soa o compasso 1. Uma tab
    escrita à mão num só andamento só bate com uma gravação tocada a tempo fixo — o cartão diz
    quantos andamentos a tab tem.
  - **O áudio de um vídeo do YouTube**: os tempos que o Songsterr tem para um vídeo, com o
    áudio desse vídeo descarregado aqui. Batem compasso a compasso só com esse áudio.

  Se carregares um ficheiro teu com os tempos de um vídeo escolhidos, aparece um aviso com
  **Usar o andamento da tab**. A escolha fica lembrada para a próxima tab.
- **Extra — sincronizar pelos tempos do Songsterr** (opcional): o Songsterr guarda o instante
  de cada compasso em vídeos do YouTube (marcado por pessoas ou gerado pelo Songsterr).
  **Procurar vídeos**, escolhe um, e as notas seguem esse vídeo compasso a compasso. Duas
  condições: a gravação tem de ser o áudio **desse** vídeo (o link passa para "Não tens o
  áudio?" para o descarregares) e o ficheiro tem de ser a tab do Songsterr. Depois de importar
  do Songsterr no passo 1 com a opção do vídeo, isto vem feito: vídeo escolhido e áudio
  descarregado.
  **Suavizar os tempos do vídeo** (desligado por omissão): os tempos de um vídeo são marcados à
  mão e às vezes um compasso fica fora do sítio (o anterior fica curto, o seguinte comprido, e
  as notas desse compasso chegam cedo ou tarde). Ligado, cada marca que fica fora do sítio entre
  duas vizinhas que batem com o andamento da tab passa para onde a tab a põe; uma mudança de
  andamento verdadeira fica como está. Os avisos técnicos da construção dizem que compassos
  mudaram. Também se liga ou desliga depois, em **Jogo → Opções**.

### Passo 4 — Detalhes

- **Título, Banda, Álbum, Ano.** Vêm do ficheiro ou das etiquetas do áudio quando existem.
- **Álbum, ano e capa → Procurar online**: lista resultados do iTunes e do MusicBrainz;
  escolhe o certo (ou "Sem capa"). Fan remixes e versões feitas por IA raramente lá estão.
  Quando o assistente sabe qual é o vídeo do YouTube da música (o do Songsterr, o áudio do
  YouTube de um GP8, ou o link que puseste em "Não tens o áudio?"), a **Imagem do vídeo do
  YouTube** também está na lista, cortada ao centro em quadrado.
  Também podes escolher uma imagem do teu computador (JPEG ou PNG), logo por baixo.
  **Ou de outro sítio:** **Procurar no Google Imagens** abre a pesquisa no browser; quando
  encontrares a capa, copia o endereço da imagem e cola-o em **Link da imagem** → **Usar**, ou
  copia a própria imagem e cola-a na página (Ctrl+V). Só são aceites imagens de sites públicos;
  WebP, GIF e outros formatos são convertidos para PNG.
- **Letra sincronizada → Procurar letra online** (LRCLIB): escolhe uma letra com tempos, ou
  nenhuma. Se o ficheiro GP já trouxer letra, nada é escolhido sozinho. Também podes carregar um
  ficheiro **LRC** ou **UltraStar TXT** (tem sempre prioridade).
- **Importar palm mute / slap / pop / tap**: desliga se não quiseres essas técnicas no chart.

**Criar CDLC** cria o projeto e começa a construção. Os tons podem ficar para depois.

## 5. A página do projeto

O projeto abre no seu **centro**: a capa, o título (com **Editar info** e, depois de uma
reconstrução, **Versão anterior**), quanto está feito, o **próximo passo** e seis blocos. Cada
bloco diz o seu estado (verde = feito, âmbar = falta, cinzento = nada teu ali, o que também está
bem) e abre um ecrã só dele:

| Bloco | O que fazes lá |
|---|---|
| **Sincronizar** | Acertar as notas com a gravação (secção 6) |
| **Notas** | Editar, copiar e apagar notas, posições da mão, secções (secção 7) |
| **Tons** | Os sons de cada pista (secção 8) |
| **Letra** | Procurar, detetar e acertar a letra (secção 9) |
| **Capa** | A imagem e os dados da música (secção 10) |
| **Jogo** | Verificar, instalar no jogo, descarregar e exportar (secção 11) |

Por baixo dos blocos está **a música, com o braço da guitarra**: carrega em play e vês as notas da
pista que tens aberta a acender no sítio delas, com a corda a vibrar. Um anel a fechar-se anuncia a
nota seguinte. Por cima do braço aparecem a pista, o acorde ou a nota que soa e a parte da música.
Para ver outra pista, escolhe-a em Sincronizar.

Dentro de cada ecrã:

- **À direita, as ferramentas**, em botões iguais. Escolhes uma e só os controlos dela aparecem por
  baixo. A seta na margem do painel recolhe-o, para dar espaço à partitura.
- **À esquerda, a partitura** ou, nas ferramentas que precisam de espaço (a lista das palavras, os
  tons, a capa), a parte larga delas.
- **O leitor**, igual em todos os ecrãs, por baixo da partitura.
- **A barra de baixo** salta de um ecrã para outro sem passar pelo centro; **Projeto**, em cima à
  esquerda, volta ao centro, e daí **Projetos** volta à página inicial.
- **Em cima à direita:** **Desfazer** e **Refazer**, **Simples / Avançado** e **Construir**, com o
  número de alterações por construir.

Enquanto a construção corre, vês o progresso em Jogo; quando acaba, voltas ao ecrã onde estavas.

Se o teu computador for mais lento, ou preferires um ecrã mais sóbrio, liga **Reduzir efeitos** em
Definições → Geral → Aspeto.

### O próximo passo

No centro do projeto, um botão diz **uma coisa a fazer a seguir**, de quatro, por esta ordem:

1. **Sincronizar com a gravação** — feito quando marcas todas as pistas como sincronizadas.
2. **Escolher os tons** (opcional) — feito quando o projeto tem tons teus.
3. **Pôr uma capa** (opcional).
4. **Instalar no jogo** — feito quando esta versão está na pasta dlc do jogo.

Um clique leva-te à página certa. A seta ao lado mostra o caminho todo: **Ir** a qualquer passo,
**Saltar** um passo opcional (em **Instalar no jogo**, **Já tratei disto**, para quando copias o
PSARC à mão) e **Retomar** um que saltaste. Os passos saltados ficam guardados no projeto e
passam para as versões novas. Quando está tudo feito, o botão diz **Pronto a jogar**. Se algo
impede o jogo de ler a música (falta o Wwise e o PSARC sai sem som, ou o PSARC tem falhas
conhecidas), o botão fica vermelho e diz isso antes de qualquer passo.

### Simples ou Avançado

Em cima à direita, no projeto (e em Definições → Geral → **Nível de detalhe**) escolhes
**Simples** ou **Avançado**, para a aplicação toda. **Simples** mostra só o que é preciso para
levar uma música ao jogo; **Avançado** mostra todas as ferramentas. Quem começa a usar o
RockForge começa em Simples; quem já o usava antes desta escolha existir fica em Avançado. Nada
se perde ao mudar: uma correção, um tom ou uma exportação feitos com uma ferramenta avançada
continuam a valer. Ao passar para Simples desligam-se as vistas que ele esconde (pista 3D,
tocar, barras de áudio, legenda, duas pistas, todas as notas, metrónomo, filtro, o trecho A–B).

Em Simples ficam escondidos: no leitor, o trecho A–B, o metrónomo e o filtro; em **Vista**, a
pista 3D, tocar, a legenda, as barras de áudio e todas as notas; em **Sincronizar**,
Mover trecho, Compassos, Ataques, Pista principal e Princípio e fim; em **Notas**, Posição da mão,
Secções, Duas pistas e Ficheiro GP; em **Tons**, os tons diferentes por pista, Mudança de tom,
Sugestões e Tons com IA; em **Letra**, ordenar, alinhar pela voz, exportar LRC e voltar à letra da
pauta; em **Jogo**, o bundle, as Opções, Guitar Pro, Projeto e Ajustes; nas Definições, Tons e IA,
Python ML, Stems, Volume e GPU.

### Construir

Tudo o que mudas (sincronização, notas, secções, tons, letra, afinação) fica **pendente**: vês
e ouves o resultado na partitura, mas o PSARC só muda quando carregas em **Construir**. Cada reconstrução cria uma **versão nova** do projeto e pergunta se pode apagar
a anterior quando a nova ficar pronta. Se a reconstrução falhar, a anterior fica.

**Desfazer / Refazer** (as setas em cima à direita, **Ctrl+Z** e **Ctrl+Shift+Z** ou **Ctrl+Y**)
andam para trás e para a frente nessas alterações pendentes, em qualquer página: uma correção
de sincronização, um andamento, uma nota editada ou apagada, uma palavra da letra, uma secção,
um tom. Cada passo é o que fizeste entre duas pausas (um arrastar inteiro conta como um).
Dentro de um campo de texto, Ctrl+Z desfaz o que escreveste no campo. Desfazer não volta
para trás de uma reconstrução: começa sempre na versão aberta.

As alterações pendentes também ficam **guardadas automaticamente** neste browser. Se fechares a
aplicação (ou o computador desligar) antes de reconstruir, ao reabrir o projeto pergunta se as
queres recuperar. Ficam pendentes como antes; Desfazer volta à versão construída. Se uma construção falhar, também não
as perdes: carrega em **Voltar às minhas alterações** na página da falha.

### A partitura e o leitor

- **O leitor:** play/pausa (ou Espaço), recuar e avançar 5 s, tempo, velocidade (25–100 %),
  **Trecho** e **Som**:
  - **A** e **B** marcam no cursor o início e o fim do trecho (ou as teclas **[** e **]**); com
    os dois marcados o trecho repete-se sozinho, e o botão ao lado (ou **L**) liga e desliga a
    repetição. Enquanto repete, a reprodução fica entre A e B (dar play de fora começa em A);
    parado, o cursor anda livremente. O trecho aparece a roxo na partitura; o **×** tira-o.
    Bom para ouvir um passo devagar (com a velocidade) até a sincronização bater. Para aprender o
    trecho, o painel **Tocar** tem **Subir a velocidade no trecho A–B** (como o Riff Repeater):
    escolhe onde começar (por exemplo 60%) e até onde ir, e a cada passagem a velocidade sobe 5%
    ou 10% — quando acertas a percentagem escolhida das notas (com a guitarra ligada) ou a cada
    1, 2 ou 3 passagens (sem guitarra). Por baixo diz como correu cada passagem;
  - volumes da música e das notas, **Tique por nota**;
  - **Metrónomo** (o volume do clique, até 400 %) e **Clique em cada tempo**: um clique em cada tempo da
    partitura, como está desenhada (com as correções ainda por aplicar), o 1.º tempo de cada
    compasso mais agudo — ouve-se se a grelha de compassos bate com a música. Com as **Barras de
    áudio** ligadas aparece também a faixa do metrónomo: cada tempo verde quando um ataque da
    faixa de cima (escolhe a bateria separada) cai nele, laranja quando está fora, cinzento sem
    ataque perto, e o total e quanto a grelha está adiantada ou atrasada;
  - **Ouvir melhor**: **Ao abrandar, manter o tom** (ligado por omissão) — com a velocidade
    abaixo de 100 % a música fica mais lenta sem ficar mais grave, para conferires as notas
    devagar; desligado, abranda como uma fita. E um filtro só para a música (não para os
    tiques): **Só os graves (bombo, baixo)**, **Só os médios (guitarra, voz)** ou **Só os
    agudos (pratos, palhetada)**, com a **Frequência** ajustável — os graves ajudam a ouvir o
    tempo, os agudos o ataque de cada palhetada;
  - **Fonte de áudio**: a mistura completa; **«pista» (sintetizada)**, as notas dessa pista
    tocadas sozinhas e limpas, boas para conferir a sincronização de cada pista;
    **Voz (sintetizada)**, a melodia em que a letra do GP é cantada; e, depois de
    **Separar instrumentos** (Demucs, demora minutos), as faixas separadas. A faixa "guitarra"
    junta todas as guitarras: Lead e Rhythm não se separam da gravação;
  - **Testar tom**: ouve as notas com o carácter de um tom teu (aproximação — o som real só
    existe no jogo). Com o Wwise 2013, o som passa pelos efeitos do jogo: ao abrir o projeto, o
    Play fica cinzento até a pista no ecrã estar pronta, e diz em que tom e passo vai (as outras
    pistas continuam por trás). Para tocares logo, desliga **Notas**. Depois de editares, o Play continua disponível e ouves o som simples
    até o novo render acabar.
- **Separadores das pistas:** com os nomes que o jogo lhes dá (LEAD, RHYTHM, COMBO, LEAD 2…) (o número de notas e acordes aparece com o rato por cima). Ganham um **✓ verde** quando marcas a
  pista como sincronizada.
- **O que acontece ao clicar numa nota** depende da ferramenta escolhida à direita (ver secções 6 e
  7); em baixo do cartão, **Como funciona** explica-a em pormenor. A grelha para onde as notas
  arrastadas saltam (compasso, tempo, ½, ¼, tercina, ou o cursor) escolhe-se em **Notas →
  Encaixe**, e aparece também em **Arrastar**.
- **Vista**, no leitor, escolhe o que se vê com a partitura: o zoom, a legenda, o braço, todas as
  notas, a pista 3D, as barras de áudio e **Tocar com a guitarra**.
- **A partitura:** o eixo é o tempo da gravação. Clicar no fundo move o cursor. Escolher uma
  posição na barra da música leva também a partitura para essa parte. Os compassos
  têm número; um compasso a âmbar tem o andamento alterado pelas tuas correções.
- **Só as notas** toca as notas da pista sem a gravação, a partir do cursor (na primeira nota que houver), nos
  sítios onde a partitura as mostra. Carrega outra vez para parar; o cursor fica onde paraste.
- **Braço** mostra o braço da guitarra. Com **Todas as notas** ligado, o braço mostra o nome de
  cada nota da afinação da pista; clica numa nota e ela fica realçada, com contorno tracejado onde
  está **o mesmo som** (por exemplo A2 na 6.ª corda traste 5 e na 5.ª solta) e contorno branco onde
  está **a mesma nota noutra oitava**; por baixo aparece a lista dos sítios. Clicar de novo larga-a,
  e o clique não move o cursor. Ao lado escolhes **Nome da nota (A)** ou **Nome e oitava (A2)** e
  se mostra todas as notas, só as iguais à escolhida ou só as naturais (sem #); em "só as iguais",
  nada aparece até escolheres uma nota. Sem nenhum modo escolhido, clicar numa nota da partitura
  leva o cursor a essa nota e escolhe-a no braço. No braço e na pista 3D destacam-se só as
  **cordas que vão ser tocadas** no próximo segundo e meio (ou que ainda soam); as outras ficam
  quase transparentes (com **Todas as notas** ligado, o braço mostra-as todas). Quando as notas
  soltas formam um **acorde tocado corda a corda**, a forma e o nome do acorde aparecem muito leves
  por baixo delas, para preparares a mão. O RockForge deteta notas seguidas (uma a uma ou
  duas ao mesmo tempo) em três ou mais cordas, numa só posição da mão; é uma leitura da partitura e pode mostrar um acorde que não
  o é. No jogo as formas aparecem depois de
  reconstruíres o projeto (ver **Arpejos no jogo** em Jogo → Opções). **Só a pista 3D**, ao lado, esconde a partitura e o braço e dá-lhe o espaço todo (uma ferramenta que precise da partitura volta a mostrá-la enquanto está escolhida). **Pista 3D** mostra as notas a descer como no
  Rocksmith — só com o contorno, inclinadas, a rodar até ficarem direitas quando tocam a corda (segue também as correções ainda por aplicar); quando uma nota ou acorde chega às
  cordas, um retângulo acende à volta dos trastes onde está a mão (2–5, por exemplo). Um bend é
  verde-água: o rasto da nota sobe com o bend e, na corda, a nota sobe à medida que é dobrada até à
  moldura tracejada da altura que o bend alcança (um tom = um espaço de corda) e desce quando o bend
  solta. Na pista 3D, arrasta para rodar a
  câmara (até 120° para cada lado, de rente à pista até vista de cima), depois de clicares na
  pista a roda do rato aproxima ou afasta (antes disso desloca a página; Esc ou um clique fora
  largam a pista) e um duplo clique repõe; **Câmara** tem os mesmos eixos em controlos deslizantes.
  **Gráficos** liga ou desliga, um a um, seis efeitos: brilho real, materiais que refletem
  (trastes de metal, cordas graves enroladas, madeira com relevo), cordas que vibram (e que o dedo
  puxa num bend), notas em gema 3D com sombra, palco com luzes que mudam em cada secção, e câmara
  viva. Vêm todos desligados (o aspeto de sempre); **Todos** liga-os de uma vez. Num computador
  mais lento, deixa desligados o brilho e o palco, os que mais pedem à placa gráfica.
  Na barra da pista, **O que vai para o jogo (.sng)** troca a partitura pelo que ficou no `.psarc`
  construído, com um **Nível** de dificuldade: cada frase nesse nível, ou no seu máximo quando não
  chega lá, com as âncoras da mão e as frases do `.sng`. Mostra a última construção (o pendente só
  entra depois de **Construir**) e não substitui tocar a música no jogo. Por baixo
  aparece a **Dificuldade de cada frase**, como o gráfico do Riff Repeater: cada frase com a altura
  do seu nível máximo, a linha âmbar no nível escolhido (a azul as frases que chegam lá, a cinzento
  as que ficam no seu máximo), a risca branca onde a música vai e, por cima, a frase e o nível em
  que toca; clicar numa frase leva a música ao início dela. Na pista, a linha de cada frase diz o
  nível em que toca e o máximo dela (por exemplo p3 · 8/12).
  **− / + / Repor**: zoom. **Legenda** mostra, debaixo da pauta, o que quer dizer cada marca
  (anéis, caudas, linhas, as bolas laranja dos ataques, a faixa da posição da mão…), desenhada
  como aparece; o ⓘ ao lado mostra o mesmo.
- **Tocar** (experimental) abre, por cima da partitura, o painel **Tocar com a guitarra**: liga
  a guitarra ao computador (o **Real Tone Cable** do Rocksmith ou uma placa de som), escolhe-a na
  lista e carrega em **Ligar a guitarra** — o browser pede autorização para usar a entrada de
  áudio. O medidor e a nota ao lado mostram o que chega (serve de afinador). Com a reprodução
  parada, **Calibrar o atraso** toca 8 cliques: toca uma corda solta em cada um, e o atraso entre
  as colunas e a entrada fica medido e guardado (podes acertá-lo à mão, em ms). Depois toca a
  pista com a música: cada nota solta é avaliada quando passa — anel **verde** certa e a tempo,
  **amarelo** certa mas cedo ou tarde (com os ms), **vermelho** a nota errada (com a que se
  ouviu), **vermelho tracejado** falhada — e o painel conta as certas, as seguidas e se tocas em
  média cedo ou tarde. Conta o que está desenhado (com as correções e edições por aplicar), também
  com a música mais lenta. Num **acorde**, uma moldura à volta diz se foi a tempo (verde ou
  amarela) ou errado (vermelha), e só as cordas com problema levam marca: a vermelho a que estava
  noutro traste (com o traste que se ouviu), a tracejado a que não se ouviu. Num acorde de quatro
  cordas ou mais, falhar uma ainda conta como certo; um traste errado não. Uma corda que repete
  outra uma oitava abaixo não se distingue dela. As notas abafadas e os harmónicos não são avaliados.
  **Ouvir a guitarra** manda o som da guitarra para as colunas (sem efeitos, com algum atraso).
  Com a **Pista 3D** aberta ao mesmo tempo, cada nota avaliada também se acende nas cordas, com as
  mesmas cores (um anel à volta da nota, com os ms, a nota ou o traste ouvido por cima), e em cima,
  à esquerda, a **Sequência** conta as notas certas seguidas — uma errada ou falhada volta a zero —
  com a percentagem de acerto e a melhor sequência; aos 10, 25, 50 e 100 seguidas aparece um aviso.
  Nada sai do teu computador.
- **Barras de áudio** põe duas faixas de barras por cima da partitura, no mesmo eixo do tempo:
  em cima a gravação, em baixo o som das notas da pista onde estão desenhadas (com as
  correções ainda por aplicar). Onde os picos das duas faixas não caem juntos, a partitura está
  fora de tempo. Ao lado escolhes o que as barras da gravação mostram: **Ataques** (de origem)
  marca cada batida com um pico estreito, mesmo numa guitarra distorcida, cujo volume quase não
  desce entre palhetadas; **Volume** mostra o nível do som (e é o que aparece se a análise de
  áudio não estiver instalada). E escolhes o áudio: o que está a tocar, a mistura completa ou um
  instrumento já separado (em **Som → Separar instrumentos**) — por exemplo, ouvir a mistura
  e ver as barras só da guitarra. Nos ataques podes escolher também a **bateria**, o melhor
  metrónomo para conferir as linhas de compasso. Se ligares as barras sem nada separado, a app
  pergunta se queres separar os instrumentos agora (uma vez por projeto); até lá mostra o volume
  da mistura, e **Cancelar** fica por aí, sem separar nem analisar nada. Quando a separação
  acaba, as barras passam sozinhas para o instrumento da pista. Clicar nas barras move o cursor.
  **Para ver se estão alinhadas**: com o rato por cima das barras ou da partitura, uma linha
  desce pelas duas faixas e pela pauta, e as barras dizem quanto a nota mais próxima está antes
  ou depois do ataque mais próximo dela ("Nota 20 ms antes do ataque"; verde até 15 ms), com as
  duas marcas ligadas por um traço. **Ctrl + roda do rato** faz zoom onde está o rato. Funciona
  para os últimos acertos: uma nota fora por mais de metade da distância à nota seguinte fica
  ligada ao ataque da vizinha — acerta antes o início e o andamento.
## 6. Sincronizar as notas com a gravação

### As ferramentas de Sincronizar

Em **Simples** ([secção 5](#simples-ou-avançado)) há sete, pela ordem em que se usam: **Início**,
**BPM**, **Corrigir daqui**, **Marcar a ouvir**, **Arrastar**, **Sincronização
automática** (experimental) e **Marcar como sincronizada** (também ao lado do nome das pistas, por cima da partitura). Por baixo do
cartão, **Como sincronizar** abre o caminho passo a passo.

**Avançado** junta **Mover trecho**, **Compassos**, **Ataques**, **Pista
principal** e **Princípio e fim**, e mais controlos no Início (o slider e **Detetar 1ª nota**).
Mudar de um para o outro não apaga nenhuma correção.

### Tutorial: sincronizar o projeto de exemplo

Na página inicial, **Mais ▾ → Projeto de exemplo** (ou **Abrir o projeto de exemplo** no cartão de boas-vindas) cria «Exemplo de sincronização»: uma música inventada
(um riff de guitarra, 16 compassos a 100 BPM) e uma gravação feita pelo RockForge que, de
propósito, **não** bate com a tab em três sítios. Abre-o e, com a aplicação em **Simples** e o ecrã **Sincronizar**:

1. **Início da música.** Dá play: na gravação o riff só começa aos 2 segundos, e na partitura
   logo no início. Pausa na primeira nota que ouves e carrega em **= cursor** (ou escreve **2**
   no campo e Enter). A primeira nota passa a bater.
2. **Andamento.** Continua a ouvir: as notas da partitura vão ficando adiantadas, cada vez mais —
   a gravação é mais lenta do que a tab. Escreve **94** no BPM. Até ao compasso 8 tudo bate.
3. **Corrigir onde foge.** No compasso 9 a gravação acelera e as notas ficam atrasadas. Escolhe
   **Corrigir daqui** e clica na primeira nota do compasso 9: mede o andamento dali em diante
   (precisa da análise de áudio — no `.exe`, dos componentes extra). Sem ela: em **Avançado**, **Compassos → Sincronizar por compasso**, compasso **9**, ♩ = **100**, até ao **16**, **Aplicar**.
4. **Aplicar e confirmar.** **Construir**, ouve outra vez do princípio ao fim e
   **Marcar esta pista como sincronizada**.

As respostas: início 2 s, 94 BPM, 100 BPM a partir do compasso 9 — com elas as 112 notas ficam
em cima da gravação. Para voltar a tentar, cria outro exemplo; para o tirar, apaga o projeto na
página inicial.

### A forma mais eficaz

O que dá menos trabalho e erra menos, por esta ordem:

1. **Começa com uma sincronização feita por pessoas, se existir.** Um Guitar Pro 8 com o áudio
   lá dentro (deixa marcado "Usar o áudio que vem dentro do ficheiro GP"), ou a tab do Songsterr
   com os tempos de um vídeo e o áudio **desse** vídeo (no passo 3 do Novo projeto). Já vem
   compasso a compasso: muitas vezes basta ouvir e marcar como sincronizada.
2. **Acerta o início** (passo 1) — com o cursor em cima da 1ª nota e **= cursor** (ou, em
   Avançado, **Detetar 1ª nota**). Se a partitura se afasta por igual ao longo da música, acerta o **BPM**
   (passo 2).
3. **Tab que nunca foi sincronizada** (um só andamento): **Marcar a ouvir**, em cada compasso,
   com a reprodução abrandada (90% ou 75%) e **Suavizar os toques** ligado. É o método mais
   fiável para estas tabs: és tu a dizer onde começa cada compasso.
4. **O que ainda foge:** modo **Corrigir daqui**. Ouve até a partitura começar a fugir, clica
   nessa nota, e repete ao longo da música. O que está para trás não se mexe.
5. **Confirma com os Ataques da gravação.** Separa primeiro os instrumentos (**Som → Separar instrumentos**) e mede num só (a guitarra, ou o baixo na pista Bass): os círculos e
   traços laranja mostram onde a partitura não bate. Corrige-os com **Alinhar compasso** ou
   arrastando notas.
6. **Várias pistas:** acerta primeiro a mais fácil de ouvir e põe-na como **Pista principal** —
   as correções passam para as outras. Com uma pista Bass, o baixo separado é o que dá ataques
   mais limpos. Depois confirma cada pista.
7. **Construir**, ouve outra vez, e **Marcar esta pista como sincronizada**.

A **Sincronizar automaticamente** (experimental) pode poupar tempo numa tab com o andamento a
variar, mas só depois de acertares o início, e ouvindo sempre o resultado. Mede na mistura de
propósito: as batidas da bateria ajudam-na; no baixo separado erra mais.

### Passo a passo, numa tab que nunca foi sincronizada

Um exemplo do princípio ao fim, para quem começa (no ecrã **Sincronizar**):

1. **Um andamento certo.** O número **♩ =** por cima das notas mostra o andamento em cada sítio.
   Se ele muda a meio da música e a gravação não, em **Andamento** escreve o BPM da gravação em
   **Um só andamento** e carrega em **Aplicar à pista toda**: todos os compassos passam a esse
   BPM e o início fica onde está. Se a partitura só se afasta por igual, basta o **BPM** de cima.
2. **O primeiro compasso.** Em **Início da música**, **Detetar 1ª nota** (ou o cursor em cima da
   1ª nota e **= cursor**). Ouve os primeiros compassos.
3. **Ao longo da música.** Dá play e, quando a partitura começar a fugir, pausa no ponto onde
   devia estar uma nota. Duas maneiras de levar tudo o que vem a seguir:
   - modo **Corrigir daqui**: clica nessa nota — fica tudo para trás no sítio, e o resto é
     esticado ao andamento da gravação;
   - ou **Notas → Selecionar → Do cursor até ao fim** (**Shift+End**) seleciona todas as notas daí até ao
     fim, e no modo **Arrastar** arrastas uma delas: movem-se todas juntas, e as de trás não
     mexem.
   Repete mais à frente, sempre do princípio para o fim.
4. **Confirma** com a reprodução abrandada, ou com os **Ataques da gravação**, e no fim
   **Construir** e **Marcar esta pista como sincronizada**.

Os passos seguintes, um a um, numa pista de cada vez (no ecrã **Sincronizar**):

### Passo 1 — Início da música

O segundo em que se ouve a 1ª nota **desta pista**. Quatro maneiras:

- escrever o valor e carregar Enter — com vírgula ou ponto (1,25), ou em minutos (1:02.5);
  ↑/↓ acertam 0,01 s (Shift 0,1 s, Alt 0,001 s), Esc desiste; os botões **−**/**+** ao lado
  acertam 1 ms por clique (Shift 10 ms, Alt 100 ms; mantém carregado para repetir); ou usar o deslizador;
- pôr o cursor onde a nota soa e carregar em **= cursor**;
- **Detetar 1ª nota**: clica no botão, depois na onda onde a 1ª nota soa, e por fim nessa nota;
- **Acertar pelos ataques**: mede os ataques da gravação (como os **Ataques da gravação**),
  procura o deslocamento, até 0,3 s, que põe mais notas em cima de um ataque, e move a pista
  inteira por ele. Serve para uma pista toda adiantada ou atrasada a mesma quantidade — por
  exemplo, com os tempos de um vídeo do Songsterr. Se o ritmo for tão regular que dois encaixes
  servem igualmente, não mexe; se a diferença crescer ao longo da música, avisa, porque aí é o
  andamento que precisa de acerto. Só move a pista que está aberta: escolhe-a como **Pista
  principal** para as outras acompanharem.

### Passo 2 — Andamento

Se a partitura se vai afastando por igual ao longo da música (o ficheiro foi escrito num BPM
ligeiramente diferente), muda o **BPM**. As notas deslizam sobre a onda em tempo real.
**Repor GP** volta ao andamento do ficheiro.

Se a partitura **muda de andamento a meio** (o **♩ =** por cima das notas muda) e a gravação não,
**Um só andamento** → **Aplicar à pista toda** põe todos os compassos no mesmo BPM, com o início
no sítio.

### Tab sem sincronização — Marcar a ouvir

Se a tab nunca foi sincronizada (escrita à mão num só andamento, por exemplo no Songsterr), o
mais rápido e fiável é marcares tu os compassos, no cartão **Marcar a ouvir**:

1. escolhe **A partir do compasso** (o 1 começa do início da gravação; outro qualquer, do
   cursor) e se tocas **em cada compasso** ou **em cada tempo** (mais preciso);
2. **Começar a marcar** e carrega em **B** (ou no botão grande) no primeiro tempo de cada
   compasso, a ouvir. A partitura acompanha os teus toques enquanto tocas;
3. **Backspace** tira o último toque; **Esc** termina. Podes parar a meio: o resto mantém o
   seu andamento e desloca-se com o último toque.

Para marcar com calma, abranda a reprodução no seletor de velocidade ao lado do play.
**Suavizar os toques** tira o tremor da mão. Os toques ficam em **Correções por aplicar** (um
Ctrl+Z desfá-los todos) até **Construir**; depois afina o resto com **Corrigir
daqui**.

### O ritmo da tab não bate com o que ouves — marcar cada ataque

Quando o problema não é o andamento mas as próprias notas (uma palhetada a mais, um ritmo mal
escrito), marca o que ouves no mesmo cartão, sem mexer na partitura:

1. em **Marcar a ouvir**, escolhe **Toco em cada ataque (cada palhetada)**, põe o cursor um
   pouco antes da passagem e carrega em **Começar a marcar**;
2. carrega em **B** em cada palhetada que ouves (Backspace tira o último toque, Esc termina).
   Os toques ficam por cima da pauta, a verde, e guardados com o projeto, uma lista por pista;
3. no quadro **Ataques marcados**: um traço verde é um toque que bate com uma nota; um traço
   alto com linha tracejada é um toque sem nota; um quadrado verde é uma nota sem toque perto.
   **Diferença anterior / seguinte** leva o cursor a cada uma, e a linha de estado diz em média
   quantos ms as notas estão antes ou depois dos toques;
4. para corrigir, escolhe **Ataques marcados** em **Encaixar em**: as notas que arrastas ou
   acrescentas em **Editar notas** vão para os toques. Ou seleciona notas (por exemplo **Do
   cursor até ao fim**) e carrega em **Encaixar as notas selecionadas nos toques** — cada nota
   ou acorde vai para o toque mais perto, até 250 ms. Isto muda as notas, não o andamento, e
   fica pendente até **Construir**.

Marcar outra vez uma passagem substitui só os toques entre onde começaste e o último toque.
**Desfazer** volta atrás e **Apagar os toques desta pista** tira-os todos.

### Andamento que varia — Sincronizar automaticamente (experimental)

O cartão **Sincronizar automaticamente**, marcado **Experimental**, faz o mesmo que marcar a
ouvir, mas sozinho: analisa a gravação e leva cada compasso para onde as suas notas soam,
deixando o andamento mudar ao longo da música. **Pode errar** — usa-o assim:

1. acerta primeiro o início do compasso de onde partes (passo 1, ou "= cursor") e o andamento
   aproximado;
2. escolhe **A partir do compasso** e carrega em **Detetar e alinhar** (pode demorar um minuto);
3. ouve o resultado. Os compassos em **Verifica de ouvido** são os que vêm a seguir a uma pausa
   ou onde as notas não bateram com o que se ouve — confirma-os e corrige com **Corrigir daqui**
   ou arrastando notas.

**As correções que já fizeste à mão ficam onde as puseste** e só os compassos entre elas são
alinhados. Por isso, se um sítio sair mal, corrige-o à mão e carrega outra vez em **Detetar e
alinhar**: o resto alinha-se à volta dessa correção. Contam as que ainda estão pendentes, não as
que já aplicaste com uma reconstrução; e o início sozinho não conta, é só o ponto de partida. Para
recomeçar do zero, desliga **Manter as correções que já fiz à mão**.

Fica tudo em **Correções por aplicar** (um Ctrl+Z desfaz tudo) até **Construir**.
Precisa da análise de áudio (o extra de ML, ou os componentes extra no `.exe`).

### Ritmo da tab errado — Ataques da gravação

Quando a tab tem o **ritmo** errado (comum nas tabs feitas à pressa), o cartão **Ataques da
gravação** mostra onde. **Detetar ataques** marca por cima da pauta cada ataque que se ouve na
gravação: traços azuis onde há uma nota da pauta perto, e a **laranja** as diferenças — um
círculo numa nota sem ataque perto, um traço onde há um ataque forte sem nota. **Diferença
anterior/seguinte** leva o cursor a cada uma, para ouvires e corrigires com **Editar notas**.

- Sincroniza primeiro: a comparação usa a partitura tal como está no ecrã.
- Em **Medir em** escolhes onde: num instrumento já separado (**Som → Separar instrumentos**) — por omissão a guitarra, e o baixo na pista Bass — ou na mistura, onde a
  bateria e a voz também dão ataques. Sem nada separado, pergunta antes de medir na mistura.
- **Alinhar pelo baixo:** o baixo separa-se melhor do que a guitarra. Com uma pista Bass, põe-na
  como **Pista principal** (em Sincronizar, Avançado), mede os ataques no baixo, corrige o baixo, e
  as outras pistas recebem a mesma mudança de tempo.
- Diz **quando** se toca, nunca que notas; com dois guitarristas aparecem os ataques dos dois.
- Não muda nada na partitura. Precisa da análise de áudio, como o cartão anterior.

### Passo 3 — Correções na partitura

Para o que sobra, escolhe a ferramenta e clica onde a partitura foge (**Marcar**, **Excerto** e **Mover seguintes** estão em **Mover trecho**; **Alinhar compasso** em **Compassos**):

| Modo | O que faz |
|---|---|
| **Corrigir daqui** (recomendado) | Ouve até a partitura começar a fugir e clica nessa nota. Fica tudo o que está antes no sítio, e o RockForge mede o andamento da gravação daí em diante e estica só o resto. Repete ao longo da música. |
| **Arrastar** | Arrasta uma nota para onde a ouves na gravação. Acerta o **tempo**, não a nota: as notas à volta esticam ou encolhem, o BPM dos compassos muda e uma nota não passa a correção vizinha. Com várias notas selecionadas, movem-se em bloco. Alt ao arrastar = sem encaixe. Também arrasta a **linha de um compasso** para onde ele começa na gravação: os compassos entre as correções vizinhas mudam de andamento (os novos BPM aparecem ao lado da linha enquanto arrastas); com **Shift**, tudo o que vem depois anda com ela. Para mudar uma nota ou um acorde de sítio, usa **Editar notas**. |
| **Marcar** | Dá play e clica na nota no momento em que a ouves: ela vai para o cursor. |
| **Excerto** | Desenha uma caixa sobre um trecho e acerta o tempo dele em bloco. |
| **Mover seguintes** | Esta nota e todas as seguintes vão para o cursor; as anteriores ficam. |
| **Alinhar compasso** | Clica numa nota ou na linha de um compasso: encosta esse compasso ao cursor (**= cursor**), ao mesmo compasso de outra pista (**= pista**), ou muda o BPM desse compasso até outro (**Andamento**). |

As correções ficam na lista **Correções por aplicar** (podes escrever o tempo exato de cada uma ou apagá-la)
até **Construir**. Uma correção marcada "⚠ cruza a anterior" contradiz outra e
tem de ser corrigida antes de reconstruir. Assim que isso acontece, com qualquer ferramenta, aparece
um **aviso vermelho por cima da partitura** com a pista e os tempos: **Ver a correção** leva-te a ela,
**Desfazer** tira a última alteração. **Construir** espera até estar resolvido.

### Marcar como sincronizada

Quando a pista bate certo com a gravação, em **Marcar como sincronizada** carrega em **Marcar
esta pista como sincronizada**: o nome da pista ganha um ✓ verde. Com todas marcadas, o projeto conta
como sincronizado. Um ficheiro sincronizado no Guitar Pro 8 ou pelos tempos do Songsterr deve
já bater certo, mas só tu o confirmas, a ouvir.

### Várias pistas

- **Pista principal:** escolhe uma; o que acertares nela passa para as outras com a mesma
  diferença de tempo (se a Lead passa de 0 para 1 s, uma pista que estava nos 30 s passa para
  31 s). Cada pista pode ainda ser acertada sozinha.
- **Aplicar a sincronização a todas as pistas:** aplica o mesmo andamento e as mesmas correções
  a todas.
- **Sincronizar por compasso** (em Compassos): alinha um compasso ao cursor ou ao mesmo
  compasso de outra pista — útil para uma pista que só entra a meio.

### Compassos, princípio e fim, e o ficheiro

- **Compassos a mais ou a menos**: quando a tab tem um compasso que a gravação não tem (uma
  repetição a mais) ou lhe falta um. Escolhe o compasso (ou **= cursor**) e **Inserir antes**,
  **Inserir depois** (um compasso vazio igual a esse) ou **Remover compasso** (sai com as notas
  que tiver); **Tempo** faz o mesmo com um só tempo do compasso (um 5/4 escrito como 4/4). Tudo
  o que vem depois anda exatamente esse tempo e os compassos à volta mantêm o andamento. Com
  **Em todas as pistas**, todas recebem o mesmo compasso. O projeto é reconstruído logo, com as
  outras alterações pendentes (edições de notas, secções, tons e letra andam com a música); para
  desfazer, abre a versão anterior. A partir dali a numeração dos compassos muda.
- **Princípio e fim → Silêncio inicial**: empurra música e notas para a frente.
- **Fim da música**: o segundo da gravação em que o jogo acaba a música. Vazio, a música vai até
  ao fim da gravação, mesmo que a pista acabe antes (um final só de outras guitarras, um fade);
  **= cursor** marca o ponto onde está o cursor, **Fim da gravação** volta ao normal. Nunca acaba
  antes da última nota.
- **Notas → Ficheiro GP → Recarregar ficheiro GP**: depois de corrigires uma nota no Guitar Pro e exportares de novo.
  Mantém sincronização, tons, letra e afinação. Se o ficheiro novo trouxer áudio, passa a ser
  essa a gravação.
- **Jogo → Ajustes → Exportar / Importar**: guarda início, andamento, correções, afinação e
  letra num JSON, para não os refazer se recriares o projeto.

## 7. Editar notas e secções

### Selecionar

Clique = uma nota; **Shift+clique** = um intervalo; **Ctrl+clique** = junta ou tira uma nota;
clique no fundo = limpa a seleção. O modo **Excerto** seleciona com uma caixa. **Selecionar → Do cursor até ao fim** (**Shift+End**) seleciona todas as notas desta pista do cursor ao fim. No modo
**Arrastar**, arrastar uma nota selecionada move a seleção toda; o resto da pista fica onde está.

### Duas pistas: passar notas de uma para a outra

Liga **Duas pistas** (por baixo da partitura, com duas ou mais pistas) e aparece outra pista por
baixo da partitura, no mesmo eixo do tempo; escolhe-a em **Pista de baixo**. Serve, por exemplo,
quando uma tab dividiu por duas pistas o que é um só guitarrista.

- **Na pista de baixo:** clique numa nota, **Ctrl+clique** junta ou tira, **Shift+clique** escolhe
  tudo entre duas notas, e arrastar num sítio vazio desenha uma caixa (só as notas dentro dela,
  cordas incluídas).
- **Na partitura de cima:** a seleção de sempre; com **Duas pistas** ligado, arrastar num sítio
  vazio também desenha uma caixa (aí escolhe pelo tempo, com os acordes inteiros).
- **↓ Passar para baixo** / **↑ Passar para cima** tiram as notas de uma pista e põem-nas na outra
  exatamente onde estavam desenhadas, na mesma corda. Com **Copiar em vez de passar** ficam nas
  duas. Se as afinações forem diferentes, o traste muda para o som ficar o mesmo (entre guitarra e
  baixo fica o mesmo traste). Notas numa corda que a outra pista não tem, fora do braço ou fora da
  música dela ficam de fora, e é dito; se já houver outra nota nesse sítio, nada é passado.

Fica pendente nas duas pistas até **Construir**; Ctrl+Z desfaz.

### Editar notas (modo ✏️ Editar notas)

- Clica numa nota: muda corda, traste, sustain, técnicas (hammer-on, pull-off, harmónico, palm
  mute, **Abafada (X)**, vibrato, tapping, slap, pop, acento), bend e slide; **Guardar** ou
  **Remover nota**.
- **Notas abafadas (X):** uma dead note do ficheiro GP aparece na pauta como **X**, como no Guitar
  Pro (o traste vê-se ao passar o cursor); no jogo, essa corda toca-se abafada. Se não devia estar
  abafada, desmarca **Abafada (X)** e reconstrói.
- **Slides:** em **Slide para** escreve o traste de chegada e escolhe **Slide até ao traste** ou
  **Slide sem altura (para fora)** (um slide de saída, que não chega a uma nota certa). **Dura (s)**
  é quanto tempo demora a deslizar: mais curto do que o sustain, a nota chega ao traste e fica a
  soar lá até ao fim do sustain (fica uma nota de slide ligada a uma nota mantida, como no
  Rocksmith); vazio, desliza durante o sustain todo. **Ligar à nota seguinte** faz a nota continuar
  na seguinte da mesma corda sem palhetar. Na pauta, o slide é uma linha até ao fim do sustain
  (tracejada sem altura), e ouve-se a deslizar.
- **Bends:** em **Bend (semitons)** escreve quanto sobe (1 = meio tom, 2 = um tom) e escolhe a
  forma: **Sobe ao longo da nota** (o bend habitual), **Sobe e fica**, **Sobe, fica e volta**,
  **Pré-bend (já dobrada)** ou **Pré-bend e volta**. Os tempos são segundos depois do ataque da
  nota: **Sobe de … a …** é quando começa a subir e quando chega ao alto, **Volta de … a …** é
  quando começa a voltar e quando está de novo sem bend. Assim, uma nota que soa um pouco antes de
  subir, fica no alto e volta é **Sobe, fica e volta** com um primeiro tempo maior que 0. Uma forma
  precisa de uma nota com sustain. Na pauta, a seta diz quanto sobe e uma linha verde-água sobre a
  cauda mostra a forma; ouve-se a subir e a descer.
- **Arrasta** uma nota para a mudar de tempo (encaixa na grelha) ou de corda (fica com o mesmo
  traste, logo muda de altura).
- Para mover **um acorde ou várias notas**: arrasta uma caixa num espaço vazio da pauta à volta
  delas (ou Ctrl+clique em cada uma) e arrasta uma das notas selecionadas — movem-se todas juntas,
  podem passar por cima de outras notas e o andamento não muda. Um clique simples no vazio
  continua a mover o cursor.
- **Shift + arrastar** uma nota duplica-a — num acorde, o acorde inteiro — e leva a cópia para
  onde a largares (o original fica). Shift+clique sem arrastar continua a selecionar.
- **Arrasta o fim da cauda** de uma nota (a pequena pega à direita) para mudar a duração; de
  volta até à nota, fica sem sustain. Não passa da nota seguinte na mesma corda.
- **↑ / ↓** sobem ou descem um traste à última nota clicada ou arrastada, e ela soa (com Ctrl,
  uma oitava) — por exemplo, um 9 que devia ser 12: clica-o e carrega três vezes em ↑.
- **Duplo-clique** num espaço vazio insere uma nota (corda pela altura do clique, tempo na
  grelha mais próxima, nunca mais larga do que semicolcheias; com **Alt**, livre). Só se podem
  pôr notas dentro dos compassos que o ficheiro tem.
- Uma nota editada e ainda não reconstruída tem um anel tracejado.

### Apagar, copiar, colar

- **Delete** (ou **Apagar** / a ferramenta **Apagar**) apaga as notas selecionadas.
  **Ctrl+Z** desfaz o apagar (como qualquer outra alteração); **Desfazer apagar** repõe só o
  último apagar, mesmo depois de outras edições.
- **Ctrl+C / Ctrl+V** (ou a ferramenta **Copiar e colar**): copia a seleção e cola-a no cursor, nesta pista ou noutra.
- **Limpar edições → Limpar esta pista / Limpar em todas** descarta as edições de notas.

### Posições da mão (FHP)

A faixa **FHP** por baixo da pauta mostra onde o jogo põe a mão (o destaque dos trastes e a
câmara), de uma posição até à seguinte: cinzento = calculadas pelo RockForge, verde-água = tuas.
No modo **Posição da mão (FHP)** (tecla **0**):

- clica numa **nota** para a mão passar para ali (o traste vem da nota mais grave);
- clica numa **barra** da faixa para mudar o traste e a largura, ou **Apagar**.

A primeira edição copia as posições automáticas, por isso só mudas as que estão mal. Uma nota
que a sua posição não cobre fica com um **anel vermelho** (joga-se na mesma, mas vale a pena
ver). **Repor automáticas** volta às do RockForge nesta pista. Cada pista tem as
suas; ficam pendentes até **Construir** e acompanham as correções de
sincronização feitas na mesma reconstrução.

### Secções (intro, verso, refrão…)

Servem para a navegação e o Riff Repeater. Em **Notas → Secções**: **+ Adicionar no cursor**,
ou o modo **Secção** e um clique numa nota. O nome e o tempo editam-se na lista.

### Levar as edições para o Guitar Pro

Em **Jogo → Guitar Pro**: **Guitar Pro com as notas editadas** cria um GP5 novo só com a pista atual, tal
como está no RockForge (os tempos são arredondados à grelha de compassos; a aplicação diz
quanto). **Guitar Pro com os andamentos corrigidos** escreve só as mudanças de andamento numa
cópia do teu ficheiro, que fica com todas as pistas.

## 8. Tons

Sem tons teus, cada pista leva o **tom standard** do DLC Builder (Lead e Combo: Marshall Plexi;
Rhythm: Orange AD50), e a aplicação diz "Tons standard".

### Criar ou editar um tom

**Criar / editar tons** abre o editor: **+ Novo tom**, escolhe amplificador, cabine e efeitos,
roda os botões (arrasta, escreve o valor, ou duplo-clique para o valor de origem). **Volume:
maior = mais alto** (0,1–36). **Guardar tom**.

Para partires de um tom que já existe por defeito, escolhe-o na lista em **Tons standard**. Ao
guardar fica uma cópia tua, que passa a tocar nas pistas que usavam esse tom; as outras ficam como
estavam. O original continua na lista, e se removeres a cópia essas pistas voltam a ele.

Para só subir ou baixar um tom não precisas do editor: cada cartão em **Tons do projeto** tem
**Volume no jogo** (o mesmo valor, 0,1–36, maior = mais alto). Conta na próxima **Construir**.

- **Biblioteca**: guarda um tom (★) para o usares noutros projetos; **Carregar** copia-o para
  este.
- **Tons das tuas músicas**: lê a pasta `dlc` do Rocksmith e lista os tons de todas as tuas
  músicas (oficiais e CDLC), com pesquisa por artista e por palavras. **Usar neste projeto**
  copia um tom.
- **Ouvir (aproximação)** (▶): num tom do projeto, no editor, na biblioteca e nos tons das tuas
  músicas, toca uma frase curta (um riff de guitarra, ou uma linha de baixo para um tom de baixo)
  com o carácter do tom — limpo, crunch ou distorção, escuro ou brilhante —, para os distinguires
  numa lista grande. **Não é o som real**: o RockForge não simula amplificadores; o som
  verdadeiro do tom só se ouve no jogo (ou no DLC Builder).
- **Descrever o som**: escreve em poucas palavras o som que queres ("crunch dos AC/DC", "o solo
  de Comfortably Numb") e o RockForge faz **um tom** com o equipamento do jogo. **Perguntar à IA**
  pergunta ao assistente que ligaste em **Definições → Tons e IA**; o botão ao lado copia o
  pedido para o colares no ChatGPT (ou noutro assistente) e depois colas a resposta em **Ou cola
  a resposta do assistente** → **Ler a resposta**. O tom entra no projeto e abre no editor; cada
  adaptação feita (um equipamento lido como o mais parecido, um controlo fora dos limites)
  aparece por baixo. **Tom de baixo** pede um tom de baixo.

### Que tom toca cada pista

Em **Tons de cada pista**:

- **Mesmos tons em todas as pistas**, ou desmarca para cada pista ter os seus (escolhe a pista
  nos separadores);
- **Tom base**: o tom com que a pista começa;
- **Tons para onde pode trocar** (máx. 4 — o limite do jogo);
- **Mudanças de tom**: marca primeiro em "Tons para onde pode trocar" os tons que a pista usa;
  depois, na partitura, modo **Mudança de tom** e clica na nota onde a troca deve acontecer.
  Para mudar o tempo em que um tom entra: arrasta a sua marca laranja (por baixo da pauta) ao
  longo da partitura, escreve os segundos no campo ao lado da mudança, ou põe o cursor no sítio
  certo e carrega em **= cursor**. Um clique na marca põe o cursor onde a troca começa.

É isto que vai para o jogo, depois de **Construir**.

### Detetar o tom e as sugestões

- **Detetar tom** separa a guitarra (Demucs, minutos) e classifica o carácter do som (limpo,
  crunch, distorcido), propondo presets do catálogo do jogo ordenados pela semelhança. Não
  identifica o amplificador real.
  Com um arranjo de baixo e um baixo na gravação, mostra também quatro tons de baixo, cada um
  com **Ouvir (aproximação)**: do limpo ao distorcido, ou do distorcido ao limpo quando o baixo
  separado soa muito distorcido. É a única coisa que se mede no baixo — não distingue um baixo
  limpo de um overdrive ligeiro —, por isso ouve-os e escolhe. Vão só para o baixo; um tom de
  guitarra nunca vai para o baixo.
- **Sugestões por secção** propõe um tom para cada parte de cada pista (limpo, rhythm, lead),
  pela gravação e pelo que a pista toca. Uma sugestão **não muda nada** até carregares em
  **Aplicar a esta pista** ou **Aplicar a todas as pistas**. Em cada linha podes trocar o tom
  sugerido por um teu (do projeto, da biblioteca ou dos teus PSARC); escolher "(o sugerido)"
  desfaz a troca.
- Se descreveste a tua guitarra em **Definições → Tons e IA**, os tons com distorção que a
  deteção e as sugestões propõem vêm **ajustados à tua guitarra** (a marca diz o que mudou):
  captadores fortes ou ativos tiram ganho e fecham um pouco o noise gate; single coils e P90
  fecham o noise gate; uma guitarra de saída fraca ganha um pouco de ganho. É uma regra prática,
  não uma medição — confere de ouvido.

### Tons com IA (ChatGPT ou outro assistente)

Para quando sabes — ou queres perguntar — que tons a música usa. No cartão **Importar tons de um
texto** (depois de construir o projeto):

1. **Copiar o pedido** põe na área de transferência um pedido pronto: a música, as pistas, as
   secções com o compasso e o tempo de cada uma, o formato da resposta e o equipamento do jogo,
   com os limites de cada controlo. Cola-o no ChatGPT (ou noutro assistente).
2. Copia a resposta **toda** e cola-a na caixa.
3. **Ler a resposta** mostra os tons (com o equipamento), onde entra cada um em cada pista — num
   gráfico por pista, como o das sugestões: uma faixa com o tom que soa em cada momento, as
   secções por baixo e, se já usaste **Detetar tom**, a distorção da gravação por cima — e
   **cada adaptação** que foi preciso fazer — um equipamento lido como o mais parecido, um
   controlo fora dos limites, uma coluna escolhida para o amplificador, um tom a mais numa pista
   (o jogo só troca entre 4 por pista). Um texto sem o bloco de tons é recusado.
4. **Aplicar** muda os tons como uma edição tua (pode desfazer-se); **Construir**
   grava-os. Uma pista que a resposta não refere fica como estava. O mesmo gráfico fica em
   **Tons de cada pista**, com os tons da pista no ecrã (também os que marcas à mão); clicar numa
   parte leva o cursor para lá.

**Onde se ouve bem cada guitarra** (opcional): escreve os trechos em que cada pista se ouve sozinha,
por exemplo `LEAD: 0:45–1:02`, ou marca A e B no leitor e carrega no nome da pista. Vai no pedido,
para a IA não misturar a Lead com a Rhythm, e fica guardado no projeto. **Só são pedidos tons para as
pistas que escreveres aí**, e o que a resposta trouxer para as outras fica de fora; com a caixa
vazia, são todas. Se já correste **Detetar tom**, o pedido leva também a distorção, o brilho e os graves que o RockForge mediu em cada secção
e em cada um desses trechos.

**Enviar também a gravação** aparece quando a IA escolhida ouve áudio. Vai a guitarra separada, se
já separaste os instrumentos, ou a gravação completa, em MP3. Está sempre desligada ao abrir um
projeto e é-te perguntado antes, porque a música sai do teu computador. É uma ajuda para o carácter
do som e para os momentos em que muda; não garante o amplificador certo.

Com um assistente ligado em **Definições → Tons e IA**, **Perguntar à IA** faz os passos 1 e 2
sozinho: envia o pedido, põe a resposta na caixa e mostra o que vai mudar. Antes de um modelo
pago, diz quanto deve custar o pedido e pergunta. Se a IA responder outra coisa, a resposta
fica na caixa para a leres.

É a opinião do assistente, não uma medição: confere de ouvido.

## 9. Letra

A letra pode vir:

- **do ficheiro GP** (ou do Songsterr): cada sílaba na sua nota, e segue as tuas correções de
  sincronização;
- **do LRCLIB**: **Procurar letra online** → **Usar** numa letra com tempos;
- **das legendas do YouTube**: **Procurar nas legendas do YouTube** mostra primeiro o vídeo do
  projeto (o do Songsterr, ou o de onde veio o áudio) e depois os que o YouTube encontra pelo
  nome da música → **Usar**. As legendas escritas por pessoas são preferidas às automáticas;
  os tempos são os desse vídeo;
- **da gravação**: **Detetar letra na gravação** (WhisperX; experimental, demora minutos). O
  **Idioma da letra** ao lado fica em **Automático** (adivinhado no trecho onde mais se canta);
  escolhe o idioma se a deteção o adivinhar mal;
- de um ficheiro LRC/UltraStar, ou escrita à mão.

**Acertar à gravação:** se a letra está toda adiantada ou atrasada, **1ª palavra = cursor** ou
−/+. Se sai do tempo a meio, **Sincronizar com a gravação** mede na voz da gravação o tempo de
cada palavra (as palavras ficam as que estão; precisa do extra de ML).

**Palavras:** a tabela edita texto, tempo, duração e fim de linha (é o fim de linha que faz o
jogo mudar de linha). **Exportar LRC** guarda a letra; **Voltar à letra da pauta** troca o que
está no editor pela letra do ficheiro GP.

**Na partitura:** em **Palavra**, clica numa palavra na partitura para a acertar
sem mudar de página: **Daqui em diante = cursor** (a palavra vai para o cursor e as seguintes
acompanham), **Só esta = cursor**, ◀ ▶, −/+.

## 10. Capa e informação da música

- **Capa:** arrasta uma imagem JPG/PNG, ou **Procurar capa online** e escolhe um resultado
  (pode também preencher o álbum e o ano). O **Link do vídeo do YouTube** por baixo junta a
  imagem desse vídeo à lista (já vem preenchido quando o projeto foi criado com um vídeo).
  Se não estiver lá, **Ou de outro sítio**:
  **Procurar no Google Imagens**, e depois cola o **Link da imagem** (→ **Usar**) ou a própria
  imagem (Ctrl+V). Vai para o PSARC na próxima reconstrução.
- **Editar info** (no centro do projeto, ou **Capa → Dados**): título, artista, álbum, ano; e as pistas, a pista juntada a um
  arranjo e as afinações do Guitar Pro. Mudar só o texto não reconstrói logo (entra no PSARC na próxima reconstrução);
  mudar pistas ou afinação reconstrói.
  A afinação de cada pista tem as afinações mais usadas (das Standard ao Drop A, Open D/G/E/C/A,
  DADGAD) e **Personalizada…**, que mostra uma nota para cada corda (corda 6 = a mais grave) para
  escolheres qualquer afinação. Uma tab importada de um PDF que não diga a afinação fica em
  standard; o passo 2 do assistente diz que afinação foi lida.

## 11. Verificar, instalar no jogo e exportar

### Antes de usar

Uma lista do que falta ou pode correr mal, cada linha com um botão para o resolver:

- **PSARC jogável** (precisa do Wwise);
- **PSARC verificado**: confere o ficheiro contra as regras cuja falha já fez o jogo fechar ou
  esconder a música. Não substitui tocar a música;
- **Tons**, **Capa**, **Sincronização** (marca cada pista em Sincronizar → Marcar como sincronizada, ou carrega aqui em
  **Marcar como sincronizada** para a música toda), **Letra**;
- **AppID / propriedade**: o PSARC usa o AppID de uma DLC que o jogador tem de possuir (escolhe-o
  em **Escolher o AppID**).

Nada é bloqueado: podes descarregar na mesma.

### Descarregar

- **PSARC para o jogo**: o ficheiro a pôr na pasta `dlc` do Rocksmith.
- **Bundle DLC Builder**: XML, áudio e projeto `.rs2dlc` para abrir no DLC Builder
  (Open project), se quiseres acabar lá.

### Instalar no jogo

**Instalar no jogo** copia o PSARC para `dlc\RockForge\` na pasta do jogo e apaga a cópia de
uma versão anterior da mesma música que o RockForge lá tenha posto. Ficheiros que puseste lá à
mão nunca são apagados (a aplicação avisa se a música ficaria repetida). Fecha o jogo antes de
instalar e volta a abri-lo para a música aparecer; com o jogo aberto a cópia pode falhar.

### Exportar e importar o projeto

**Projeto RockForge (.rfproj)** → **Exportar projeto** guarda o projeto inteiro num ficheiro: a
gravação, o ficheiro Guitar Pro, a capa e todas as correções (sincronização, notas editadas,
posições da mão, secções, tons, letra). Serve para o levar para outro computador, guardar uma
cópia antes de mexer muito ou enviá-lo a alguém. Se já separaste os instrumentos, podes
incluí-los (o ficheiro fica maior, mas quem o abre não precisa de os separar outra vez). O
ficheiro leva o projeto tal como foi construído pela última vez: se houver alterações por
aplicar, a app pergunta antes — carrega primeiro em **Construir** para as incluir.

Para abrir um, na página inicial carrega em **Mais ▾ → Importar projeto** (ou larga o `.rfproj` no cartão
"Arrasta um ficheiro Guitar Pro"). Fica um projeto novo, que é construído outra vez com tudo o
que o ficheiro traz. O que só fazia sentido no computador de origem (a cópia instalada no jogo,
as versões anteriores) não vem.

### Backup para o Google Drive

O RockForge pode guardar sozinho uma cópia de cada música na pasta do Google Drive. Se perderes o
computador ou apagares a pasta de trabalho, trazes tudo de volta. Serve também a pasta do OneDrive,
da Dropbox ou de outro disco.

1. Instala o **Google Drive para computador** e inicia sessão. É esse programa que envia os
   ficheiros para a internet; o RockForge só os grava na pasta.
2. Em **Definições → Backup**, carrega na pasta encontrada, ou cola o caminho (no Explorador, abre o
   teu Drive e copia o que está na barra de endereço, por exemplo `G:\O meu disco`) e carrega em
   **Usar esta pasta**. As músicas que já tens são copiadas logo, para uma pasta `RockForge` lá dentro.
3. A partir daí, cada música é copiada depois de **Construir**. **Guardar tudo agora** copia o que
   mudou; em **Jogo → Projeto** vês e guardas só a música aberta.

Há um ficheiro `.rfproj` por música, com a última versão construída: a gravação, o ficheiro Guitar
Pro, a capa e todas as correções. Os instrumentos separados só vão se ligares essa opção, porque
ocupam muito mais. Não vai o que ainda está por **Construir**, nem o `.psarc`, que é construído de
novo. Apagar um projeto no RockForge não apaga a cópia.

**Para trazer de volta** (por exemplo, num computador novo): escolhe a mesma pasta em **Definições →
Backup** e carrega em **Restaurar** na música, ou em **Restaurar as que faltam**. Se o backup falhar,
por exemplo com o Google Drive fechado, a página inicial avisa e podes tentar outra vez.

### Importar um PSARC

**Mais ▾ → Importar PSARC** (ou larga o `.psarc` no cartão "Arrasta um ficheiro Guitar Pro")
desmonta um `.psarc` num projeto novo: cada pista (Lead, Rhythm, Combo, alternativas, baixo)
passa a uma pista de um ficheiro Guitar Pro, com as notas do nível mais difícil e as técnicas;
os compassos ficam onde tocavam no PSARC; vêm também os tons de cada pista e as mudanças de
tom, a letra, a capa, o nome, o artista, o álbum e o ano. Serve, por exemplo, para recuperar
uma música que já tinhas feito.

O áudio de um PSARC (`.wem`) só se lê com o **vgmstream** instalado (`vgmstream-cli` no PATH). O `start.bat` descarrega-o
sozinho do GitHub do vgmstream na primeira vez que arranca; no `.exe` vem com os componentes extra, ou
sozinho em **Definições → Software → Instalar só o vgmstream**.
Sem ele, a app pede-te a gravação da música; se não começar no mesmo ponto que a do PSARC,
acerta o **Início** em Sincronizar.

O que muda, e a app diz no fim: as notas passam a ritmo escrito numa grelha de fusas (uma
tercina pode mexer uns milissegundos); dentro de cada compasso os tempos ficam iguais entre si
(até cerca de 20 ms de diferença num PSARC com tempos desiguais); uma pista com compassos
seus é posta nos compassos da primeira. Os níveis de dificuldade, as frases e as posições da
mão não vêm: o RockForge volta a fazê-los ao construir.

### Opções da construção

**Desvio da afinação (cents)**: quanto a gravação está afastada do Lá a 440 Hz (uma banda que
afina a 432 Hz fica perto de −32). O afinador do jogo usa-o para te pedir a guitarra afinada como
a gravação; é o mesmo em todas as pistas. **Detetar afinação** mede-o na gravação e preenche o
campo. A afinação das cordas (Drop D, Eb…) muda-se em cada pista em **Editar info** → **Arranjos
e afinação**.

Importar palm mute / slap / tap, e **Dificuldade dinâmica** (desliga para uma única dificuldade com
todas as notas, se o DD der problemas numa música). **Arpejos no jogo** leva para o jogo os acordes
tocados nota a nota que o RockForge deteta; desligado, só vão os que têm let ring na tab. Numa música sincronizada pelos tempos de
um vídeo do Songsterr aparece também **Suavizar os tempos do vídeo** (ver o passo 3 do novo
projeto).

**Gravação** — **sem um instrumento**: constrói a versão com a gravação sem, por exemplo, o
baixo, para o tocares tu por cima da música. Precisa de **Separar instrumentos** (no menu
**Som**, junto ao leitor, ou o botão que aparece aqui). O RockForge junta os outros instrumentos
da mesma separação (a bateria incluída) e usa essa mistura como áudio. O título ganha "(sem
baixo)", por isso no jogo é outra música, ao lado da que tem todos os instrumentos, e instalá-la
não apaga a outra. A separação nunca é perfeita: pode ouvir-se um resto do instrumento tirado.
**Completa** volta à gravação inteira. Aplica-se em **Construir**.

## 12. Um álbum de uma vez (Lote)

**Mais ▾ → Lote (álbum)**, na página inicial, cria vários projetos de uma vez: escolhe vários ficheiros GP e as gravações.
Cada GP fica com a gravação do mesmo nome (`faixa1.gp5` ↔ `faixa1.mp3`), ou pela ordem quando
os nomes não batem; um GP8 com áudio dentro não precisa de gravação. Banda, álbum e ano são
partilhados. As pistas Lead/Rhythm são escolhidas pelo nome; confere-as depois em **Editar
info** de cada projeto.

### PSARC a partir de XML do Rocksmith

**Mais ▾ → PSARC a partir de XML** junta os ficheiros de uma música que já existe como XML do
Rocksmith (por exemplo, tirados de um PSARC) num PSARC novo, sem passar pela partitura: as
notas, os níveis de dificuldade e as frases vão tal como estão nos XML. Escolhe de uma vez os
XML dos arranjos, o da letra, o das luzes, o áudio (`.wem`) e, para os tons e a capa, o PSARC de
onde vieram (um pacote grande com várias músicas também serve). A página diz o que é cada
ficheiro, avisa quando um XML é de outra música e mostra, para cada arranjo, de onde vêm os
tons. Escolhe os arranjos, a letra e as luzes, confirma o título e a banda e carrega em
**Construir PSARC**; depois **Descarregar** ou **Instalar no jogo**. Uma gravação (`.ogg`,
`.wav`, `.mp3`) em vez do `.wem` precisa do Wwise. O PSARC é uma música nova no jogo, ao lado da
original. Não fica nenhum projeto.

## 13. Definições

- **Backup**: a pasta onde fica uma cópia de cada música, e trazê-las de volta (ver
  [Backup para o Google Drive](#backup-para-o-google-drive)).
- **Geral**: idioma; **Sobre o RockForge** (a versão e o build que estás a usar; **Copiar
  informação para relatório** põe na área de transferência o que um relatório de erro precisa —
  versão, build, sistema, software encontrado e o fim do registo técnico, sem palavras-passe nem
  o teu nome de utilizador — **Relatar um erro** abre o formulário no GitHub, e **Novidades desta
  versão** mostra o que mudou); **Versões novas** (pergunta ao GitHub no máximo uma vez por hora, ligado por defeito);
  **Contar esta instalação** (desligado até dizeres que sim — a página inicial pergunta uma vez;
  envia, uma vez por versão, um número ao acaso, a versão, o tipo de instalação e o sistema, e
  ao desligar apaga o que foi enviado);
  **Pasta do Wwise** (vazio = procurar onde o Audiokinetic Launcher o instala); pasta do
  Rocksmith 2014; **AppID das músicas** (o DLC cujo AppID os `.psarc` levam — o jogo só mostra a
  música se tiveres esse DLC; por omissão «Cherub Rock», 248750; **Ler a pasta dlc** lista os
  AppID das tuas músicas, os teus DLC primeiro; vale para os `.psarc` construídos a seguir).
- **Tons e IA**:
  - **A tua guitarra e o teu baixo**: captadores, força (saída) e nome. Vai nos pedidos de tons
    à IA e ajusta os tons com distorção que a deteção e as sugestões propõem. Guarda-se logo.
  - **Assistente de IA**, para **Perguntar à IA** (em "Tons com IA" e em
    "Descrever o som"):
    - **OpenRouter**: muitos modelos, alguns grátis. **Entrar com o OpenRouter** abre a página
      deles no browser; ao voltar, a chave fica guardada. Também podes colar uma chave. Em
      **Modelo**, "Grátis" (por omissão) ou um pago, com o preço por milhão de tokens; antes de
      cada pedido a um modelo pago, o RockForge diz quanto deve custar e pergunta.
    - **Claude**: uma chave tua da API da Anthropic (platform.claude.com), paga por uso. Não ouve
      a gravação.
    - **GPT**: uma chave tua da API da OpenAI (platform.openai.com/api-keys), paga por uso. Alguns
      modelos ouvem a gravação: têm "ouve áudio" ao lado do nome.
    - **Google Gemini**: uma chave tua do Google AI Studio (aistudio.google.com/apikey), com
      uma quota grátis. Ouve a gravação.
    - **Ollama**: um modelo no teu computador, grátis e sem internet (por ex. `ollama pull
      qwen2.5:14b`). Os modelos pequenos erram mais nos valores.
  - As assinaturas do Claude e do ChatGPT não incluem a API: a chave tem créditos próprios. Antes
    de cada pedido pago, o RockForge diz o tamanho e pergunta.
  - A IA é tua: os custos e limites são entre ti e o fornecedor. A chave fica só neste
    computador, só é enviada a esse fornecedor e nunca aparece no registo técnico. Nada é
    pedido até carregares no botão.
- **Software**: no `.exe`, o cartão **Componentes extra** (o que está instalado, **Instalar
  componentes extra** / **Reinstalar**, o registo da instalação); depois, o que está instalado, o
  que falta e como o obter.
- **Python ML**: os componentes extra preenchem-no sozinhos; só serve para usar um Python 3.11
  teu que já tenha `rockforge[ml,lyrics]`.
- **Stems**: o motor de separação (Demucs; Banquet em testes).
- **Volume**: o volume alvo da gravação (a música) no jogo (LUFS), para todos os projetos. −12 por
  defeito; −10/−9 se ficar baixo ao lado do DLC oficial; −16 é o mais limpo. Não muda o volume dos
  tons (esse é de cada tom, na página Tons) e só conta nos projetos que reconstruíres depois.
- **GPU**: se a GPU deu um erro, o RockForge passa para a CPU; **Reativar GPU** depois de
  corrigires os drivers.

## 14. Atalhos de teclado

Na partitura, fora de campos de texto. **?** (ou **Vista → Atalhos de teclado**) mostra esta
lista na própria aplicação.

| Tecla | Faz |
|---|---|
| Espaço | play / pausa |
| ← / → (Shift = passo maior) | recua / avança |
| Home | vai ao início |
| [ · ] · L | marca A · marca B (no cursor) · liga/desliga a repetição do trecho |
| + / − | zoom |
| Ctrl + roda do rato | zoom onde está o rato |
| 1 … 9 · 0 | escolhe o modo e abre a ferramenta dele (o número aparece ao lado de cada um; o 0 é o décimo; o mesmo número outra vez tira o modo) |
| B · Backspace · Esc | em «Marcar a ouvir»: marca o compasso (o tempo, ou o ataque) · tira o último toque · termina |
| Shift+clique · Ctrl+clique | seleciona um intervalo · junta ou tira uma nota |
| Shift+End | seleciona todas as notas do cursor até ao fim |
| Delete | apaga a seleção |
| Ctrl+Z · Ctrl+Shift+Z (ou Ctrl+Y) | desfaz · refaz (em qualquer página do projeto) |
| Ctrl+C · Ctrl+V | copia a seleção · cola no cursor |
| Alt (a arrastar) | sem encaixe |
| Arrastar a linha de um compasso | em «Arrastar», muda o andamento dos compassos de cada lado (com Shift, move também o que vem depois) |
| Shift + arrastar uma nota | em «Editar notas»: duplica a nota ou o acorde e leva a cópia |
| Arrastar o fim da cauda | em «Editar notas»: muda a duração (sustain) da nota |
| ↑ / ↓ (Ctrl = oitava) | em «Editar notas»: sobe / desce um traste à última nota clicada |
| ? | mostra os atalhos |
| Esc | fecha um menu, popup ou a janela dos atalhos |

## 15. Problemas comuns

| Problema | O que ver |
|---|---|
| Algo correu mal e queres relatar | Definições → Sobre → Sobre o RockForge → **Copiar informação para relatório**, e cola-a no relatório (**Relatar um erro**). Um erro inesperado mostra um id: junta-o, que é o mesmo do registo técnico (`logs/rockforge.log` na pasta de trabalho). |
| A música **não aparece** no jogo | O patch de CDLC (`D3DX9_42.dll`) está na pasta do jogo? (Definições → Software.) O AppID usado é de uma DLC que tens? (Definições → Jogo → AppID das músicas.) O PSARC está em `dlc` (ou `dlc\RockForge`)? |
| Só sai o bundle, **sem PSARC jogável** | Falta o Wwise (2019/2021/2022/2023) — Definições → Software. |
| Diz que **falta o Wwise**, mas está instalado | Definições → Software diz o que encontrou: um 2024/2025 (instala também o **2023.1**, podem ficar os dois), um Wwise sem a parte **Authoring** (no Launcher, Modify → Authoring), ou nada (indica a pasta em Definições → Jogo → Pasta do Wwise). Em Exportar → "Antes de usar", **PSARC sem som** mostra o erro do Wwise quando o encontrou mas a conversão falhou. |
| As notas fogem da música | Secção 6, [A forma mais eficaz](#a-forma-mais-eficaz): início, BPM, "Marcar a ouvir" numa tab nunca sincronizada, depois "Corrigir daqui". Num ficheiro que não é exatamente a gravação (outra versão, compassos a mais), a correção tem de ser no próprio ficheiro. |
| O YouTube recusa o download | Instala o solucionador e um motor JavaScript: `pip install -U "yt-dlp[default]"` e `winget install DenoLand.Deno`, e reinicia. Se pedir sessão, escolhe **firefox** em "Sessão do browser" (a do Chrome não se lê no Windows). Ou carrega tu o MP3 do vídeo. |
| O Songsterr diz que a tab não está publicada | Só tabs publicadas podem ser lidas; escolhe outra tab da mesma música. |
| O Songsterr recusa o pedido (403) e diz que a resposta veio de uma página de proteção, ou mostra um motivo como "Access declined" | O Songsterr está a recusar pedidos automáticos, mesmo feitos como um browser. Tenta mais tarde, ou exporta a tab em `.gp` no Songsterr e carrega esse ficheiro. |
| Erro de certificado ao procurar letra, capa ou Songsterr | Confirma a data e hora do PC, o antivírus (análise de HTTPS) e `pip install --upgrade certifi`. |
| "Detetar letra/tom" ou "Separar instrumentos" não fazem nada | Falta o extra de ML (Definições → Software). No `.exe`, indica um Python em Definições → Python ML. Na CPU demora vários minutos. |
| Mudei algo e o jogo não mudou | Carregaste em **Construir** e instalaste a versão nova? Em Jogo, "No jogo está uma versão anterior" quer dizer que não. |
| A reconstrução falhou | A mensagem fica em Jogo; a versão anterior mantém-se e **Voltar às minhas alterações** repõe o que tinhas mudado. Uma nota fora dos compassos do ficheiro, ou correções de sincronização que se cruzam, são as causas mais comuns. |
| O som está baixo ou com ruído no jogo | Definições → Volume (volume alvo); no editor de tons, o Volume (maior = mais alto), o ganho do amplificador e o noise gate. |
