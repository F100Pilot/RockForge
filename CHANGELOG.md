# Novidades

**English:** [CHANGELOG.en.md](CHANGELOG.en.md)

As alterações de cada versão. As entradas também vão em inglês, no `CHANGELOG.en.md`.

## [Por lançar]

## [0.13.0 beta 4] — 2026-12-29

### Correções

- **Ler uma pasta dlc grande já não parece bloquear.** Com milhares de músicas, a leitura ficava cada vez mais lenta e o RockForge deixava de responder. Uma coleção de teste com 12 mil músicas em subpastas lê-se agora em cerca de 20 segundos (depende do disco), e a aplicação continua a responder. Uma subpasta que aponta para uma pasta acima dela também já não prende a leitura.

## [0.13.0 beta 3] — 2026-12-29

### Correções

- **O RockSniffer já deve ler as músicas com letra.** Faltavam campos nos dados da letra dentro do `.psarc` e alguns vinham vazios, o que fazia o RockSniffer recusar a música inteira. Agora têm os mesmos campos que as músicas do próprio jogo, e uma música sem ano leva 0 em vez de ficar vazia. As músicas já feitas precisam de ser construídas de novo.

## [0.13.0 beta 2] — 2026-12-29

### Correções

- **A porta 8000 ocupada já não impede o RockForge de abrir.** Se outro programa a estiver a usar, o RockForge abre na porta livre seguinte e diz qual. Se já houver um RockForge ligado, abre a página desse em vez de dar erro. Nunca arranca um segundo, que estragaria o trabalho do primeiro. Vale para o `start.bat` e para o `.exe`. O browser guarda as preferências por endereço, por isso noutra porta podem aparecer as de origem.
- **Os tons standard já se podem editar.** Não apareciam na lista de «Criar / editar tons». Agora estão lá, em «Tons standard»: abres um, mudas o que quiseres e, ao guardar, fica uma cópia tua nas pistas que o usavam. As outras pistas não mudam, e o original continua disponível.
- **Correções de sincronização que se cruzam são avisadas logo.** Um aviso por cima da partitura diz a pista e os tempos, com «Ver a correção» e «Desfazer», e «Construir» espera até estar resolvido. Antes só davas por isso quando a construção falhava.
- **Uma construção que falha já não apaga as tuas alterações.** Na página da falha, «Voltar às minhas alterações» abre a versão anterior com tudo o que tinhas mudado. E a pergunta que oferece recuperar alterações guardadas tem agora o botão «Recuperar»; dizia «Remover».

## [0.13.0 beta 1] — 2026-12-23

### Alterações

- **Backup das músicas para o Google Drive.** Em Definições → Backup escolhes a pasta do Google Drive neste computador (ou do OneDrive, da Dropbox, de outro disco) e o RockForge guarda lá uma cópia de cada música depois de cada construção: a gravação, o ficheiro Guitar Pro, a capa e todas as correções. Num computador novo, ou se perderes a pasta de trabalho, «Restaurar as que faltam» traz tudo de volta. Precisas do programa «Google Drive para computador», que é quem envia os ficheiros. Está desligado até escolheres a pasta.
- **Construir e usar é mais rápido.** Músicas com muitos arpejos constroem-se em menos tempo, e a página inicial só se redesenha quando algo muda.
- **As chaves da IA saem da pasta de trabalho, no Windows.** Essa pasta está em Documentos, que o OneDrive pode estar a enviar para a nuvem. As chaves passam para a pasta de dados local do Windows, sozinhas, na primeira vez que forem precisas. Se tens o OneDrive a guardar os Documentos, o mais seguro é criares chaves novas e apagares as antigas no site do fornecedor.

### Correções

- **Segurança: um projeto de outra pessoa podia correr código no RockForge.** Um ficheiro `.rfproj` preparado para isso punha código no botão de um pedal, que corria ao abrires esse tom. Agora só entram números, e um ficheiro assim é recusado. Atualiza antes de importares projetos de outras pessoas.
- **A placa NVIDIA passa a ser usada.** O comando que o RockForge mostrava para instalar o PyTorch da placa não mudava nada quando a versão só para CPU já lá estava. Está corrigido, e o `start.bat` faz agora a troca sozinho quando encontra uma placa NVIDIA (cerca de 2,5 GB, uma vez). No `.exe`, usa «Reinstalar» nos componentes extra, em Definições → Software.
- **O botão de copiar copia só o comando** em Definições → Software; levava também a nota a seguir, e o comando dava erro.

## [0.12.0 beta 23] — 2026-12-23

### Alterações

- **O nome de cada tom diz em que pista toca.** «LEAD · Main distortion» e «RHYTHM · Main distortion» em vez de dois nomes iguais, nos cartões, nas listas e na partitura. A pista muda sozinha quando dás o tom a outra, e um tom que ninguém usa diz «Sem pista».
- **«De um texto» chama-se agora «Tons com IA».** É a ferramenta que pede os tons à IA, ou lê a resposta que colares.
- **Claude e GPT em «Perguntar à IA».** Em Definições → Tons e IA podes agora ligar o Claude ou o GPT com a tua chave da API, além do OpenRouter, do Gemini e do Ollama. A API é paga à parte da assinatura, e o RockForge pergunta antes de cada pedido.
- **A IA pode ouvir a gravação.** Em Tons → Tons com IA, com uma IA que ouve áudio (Gemini, alguns modelos GPT e do OpenRouter), podes enviar também a guitarra separada ou a gravação completa. Está desligado de origem e pergunta sempre antes, porque a música sai do teu computador.
- **Diz à IA onde se ouve cada guitarra.** Uma caixa nova leva os trechos em que a Lead e a Rhythm se ouvem sozinhas («LEAD: 0:45–1:02»); marca A e B no leitor e carrega na pista para os escrever. Só são pedidos tons para as pistas que lá escreveres; se a resposta trouxer tons para outras, ficam de fora e isso é dito.
- **O pedido leva o que o RockForge mediu.** Depois de «Detetar tom», vai também a distorção, o brilho e os graves de cada secção e de cada um desses trechos, mesmo que copies o pedido para colar noutro sítio.
- **O `start.bat` verifica as dependências em cada arranque e descarrega o que faltar.** Já não é preciso instalar nada antes: se faltar o Python 3.11, o Git, o ffmpeg ou o Deno, instala-os com o winget, e vê também se todos os pacotes estão lá, e não só quando a lista muda. Sem internet, avisa e arranca com o que houver, desde que o essencial esteja instalado. O Windows pode pedir autorização numa instalação. O Wwise continua a ser instalado por ti.
- **O `start.bat` abre o RockForge numa janela só dele**, sem separadores nem barra de endereço, quando o Chrome está instalado. Sem o Chrome, abre no browser predefinido, como antes.

### Correções

- **Um tom pedido para uma pista fica só nessa pista.** Ao aplicar uma resposta da IA (ou uma sugestão) só para a LEAD, as outras pistas sem tom escolhido passavam a tocar o mesmo tom. Agora ficam com o que tinham, e a pré-visualização diz quais são. Um projeto já construído assim fica certo ao carregar em «Construir». Se numa pista tinhas deixado o tom por escolher de propósito, passa a usar o tom standard.
- **«Ler a resposta» já se vê e aceita mais respostas.** O RockForge leva-te até ao resultado, que aparecia por baixo da caixa e podia ficar fora do ecrã. E lê também uma resposta em que a primeira `{` ficou fora do bloco ou se perdeu ao copiar.
- **O conversor de PDF já não estraga a instalação das outras ferramentas.** Instalado à parte pelo `start.bat`, trazia uma versão do `numpy` que a separação de instrumentos e a deteção da letra não aceitam. O próximo arranque repõe a versão certa.
- **Gravações `.m4a` sem avisos na análise.** O RockForge converte-as com o ffmpeg antes de medir ataques, andamento, afinação e tom, em vez de usar um leitor que vai desaparecer. Os resultados são os mesmos.

## [0.12.0 beta 22] — 2026-12-22

### Alterações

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


## [0.12.0 beta 21] — 2026-12-21

### Correções

- **«Sincronizar automaticamente» respeita as correções que já fizeste à mão.** Antes, voltava a mexer em todos os compassos, incluindo os que já tinhas acertado. Agora esses ficam onde os puseste e só os compassos entre eles são alinhados. Se um sítio sair mal, corrige-o e carrega outra vez. Contam as correções ainda pendentes, não as que já aplicaste com uma reconstrução. Para recomeçar do zero, desliga «Manter as correções que já fiz à mão».
- **O alinhamento automático falha menos depois de uma pausa.** Em músicas de teste sem bateria e com pausas, alguns compassos escorregavam mais de meio segundo; agora ficam no sítio. A análise demora mais cerca de um segundo por música. Testado só em músicas sintetizadas.
- **O som das notas para o Wwise prepara-se em segundos.** Antes de chegar ao Wwise, era feito no browser de uma vez só, e o tempo disparava com o número de notas: numa música densa tocada num só tom podia levar minutos, sem nada a acontecer no ecrã.
- **Notas até 40 ms adiantadas ou atrasadas no som do Wwise.** O atraso que os efeitos acrescentam era medido em cada troço entre trocas de tom, e num troço curto podia sair errado. Agora mede-se uma vez por tom.
- **O início da música já não perde a correção.** Com várias correções, o primeiro tempo podia ficar de fora por menos de um milésimo de segundo e voltar ao sítio antigo; acontecia nas pistas que seguem a «Pista principal» e podia acontecer na reconstrução.
- **O botão «pré-visualizar», por baixo da partitura, passa a chamar-se «Só as notas» e responde logo.** Tocava desde o início da música, com o silêncio todo da introdução e o cursor parado, e parecia não fazer nada. Agora começa na primeira nota a partir do cursor, com o cursor a andar e o som de corda das outras notas.
- **Escolher uma posição na barra da música leva a partitura até lá.** Com a música parada, o cursor mudava de sítio mas a partitura ficava onde estava, e tinhas de o ir procurar. Agora acompanha enquanto arrastas e fica com o cursor ao centro.

### Alterações

- **Os tons no Wwise ficam prontos mais cedo.** O render começa ao abrir o projeto, sem esperar pela gravação: primeiro a pista no ecrã, depois as outras por trás. Cada tom passa a ser um só render, por muitas trocas que a música tenha. Se o Wwise ficar preso, é parado e tenta-se outra vez, em vez de ficar à espera sem fim.
- **O Play espera pelos tons.** Se estiver escolhido um tom em «Testar tom», o Play fica cinzento ao abrir o projeto até o Wwise acabar a pista no ecrã, e diz em que tom e em que passo vai. Se passares para uma pista que ainda não está pronta, essa passa à frente e o Play espera por ela. Volta a esperar se mudares o tom a ouvir. Depois de editares notas ou a sincronização, o Play continua disponível e ouves o som simples até o novo render acabar. Se um render falhar, ou se desligares «Notas», o Play fica logo disponível.
- **O painel ao lado da partitura pode ser recolhido.** A seta no topo de Sincronização, Secções e Letra reduz o painel a uma tira estreita e a partitura fica com o espaço. Carrega na seta ou num dos separadores para o voltar a abrir; a escolha fica guardada.
- **Barras de deslocamento com o aspeto da aplicação.** As da partitura, das páginas e das listas eram as brancas do Windows; agora são escuras, finas e arredondadas. A barra da música também ficou mais limpa, e um projeto aberto já não mostra uma segunda barra vertical ao lado.

## [0.12.0 beta 20] — 2026-12-21

### Correções

- **Os acordes repetidos (por exemplo, um power chord tocado várias vezes seguidas) deixaram de ter cauda.** No jogo, as caudas passavam o acorde seguinte, mesmo a 100 %, embora o RockForge mostrasse um intervalo. Os ficheiros oficiais do jogo não dão duração a estes acordes, e o RockForge passa a fazer o mesmo. Um acorde que precise da cauda (vibrato, bend, slide, deixar soar) mantém-na. Os projetos já criados precisam de ser reconstruídos.

## [0.12.0 beta 19] — 2026-12-21

### Novidades

- **Definições → Software verifica sozinho o que antes ficava «por confirmar»:** pergunta ao Python das funcionalidades de IA se o PyTorch é a versão para GPU e que placa vê; pergunta ao próprio yt-dlp se tem o solucionador do YouTube; e procura o Rocksmith também no registo do Windows e nas pastas de cada disco, para ver se o patch dos CDLC está lá. «Verificar de novo» repete as perguntas. Só fica «não verificável» o que mesmo assim não responde (por exemplo, o jogo noutro computador).

## [0.12.0 beta 18] — 2026-12-21

### Novidades

- **A letra a partir das legendas do YouTube:** na página Letra, «Procurar nas legendas do YouTube» mostra o vídeo do projeto (o do Songsterr, ou o de onde veio o áudio) e os que o YouTube encontra pelo nome da música; «Usar» põe a letra no editor com os tempos das legendas, preferindo as escritas por pessoas às automáticas. Precisa do yt-dlp, o mesmo que descarrega o áudio.
- **Idioma da letra:** ao lado de «Detetar letra na gravação», escolhe o idioma ou deixa em «Automático».
- **Os fps (Definições → Mostrar fps) passam para o painel lateral do projeto**, por baixo de Exportar, num pequeno mostrador com as imagens por segundo, um gráfico das últimas imagens, a pior imagem e as que passaram do limite. Antes ficavam num quadro em cima do botão Definições.
- **Uma guitarra sintética mais real à entrada do Wwise:** as notas que entram nos efeitos do jogo passam a ter palheta (ponto e força variáveis, um clique no ataque), a subida de afinação de uma corda acabada de tocar, a cor de um pickup de ponte e pequenas variações entre cordas; os acordes passam a ser rasgados. Em Definições → Geral (Avançado), «Guitarra sintética»: Realista (por defeito) ou Simples, para comparares.

- **O som dos tons no Wwise ganhou largura, e as notas ouvem-se por cima da gravação:** o delay, a reverb e o chamber dos tons passam a ser estéreo, como no jogo (opção «Som estéreo nos tons (Wwise)» em Definições → Geral, em Avançado, ligada por defeito; só o Lead de exemplo ganha largura, o Rhythm não). E o volume das notas e da guitarra DI parte agora 4 dB abaixo da gravação e sobe até +3 dB com o controlo «Notas» no máximo (antes ficava 10 dB abaixo mesmo no máximo).

- **A partitura toca sem travamentos:** o trabalho pesado do render do Wwise (as contas sobre milhões de amostras) passou para um worker, e durante o play a página já não refaz a lista de projetos nem redesenha a partitura sem tu pedires. Numa música de 3,5 min com 1500 notas, as imagens acima de 20 ms passaram de 49 em 10 mil para quase nenhuma. O cursor mexe-se só pela placa gráfica, e o que precisa de preparação (o áudio e as primeiras notas) fica pronto quando abres o projeto, e não na primeira nota. Em Definições → Geral (Avançado): «Imagens por segundo da partitura» (máximo do ecrã, 60 ou 30) e «Mostrar fps enquanto a música toca».

- **O render no Wwise é muito mais rápido, e podes comparar o som:** o que demorava quase um minuto numa música de 3 min leva agora uma fração (o resultado é exatamente o mesmo; com o componente numpy instalado, a parte do RockForge desceu de 8,5 s para 0,2 s por passagem). Em Avançado, cada tom tem «Ouvir aproximação» ao lado de «Ouvir (Wwise do jogo)»: toca as mesmas notas pela aproximação antiga, ao mesmo volume, para ouvires só a diferença.

- **As barras de áudio já não falham por falta de memória:** a gravação é analisada aos bocados (o pico baixou de 413 para 153 MB numa música de 4 min), e quando o PC fica mesmo sem memória a página diz-te isso — fecha programas ou aumenta o ficheiro de paginação do Windows — em vez de «Não foi possível medir os ataques».

- **Com o Wwise: a tua gravação DI toca a música toda, e os wahs automáticos mexem:** em Áudio ▾ há «A minha guitarra (DI) pelo tom» — gravas a guitarra limpa a tocar a música de ponta a ponta (a página Tons guarda-a) e o RockForge passa-a pelo tom do jogo e toca-a por cima da gravação, a partir do instante que escolheres em «Começa em». Os wahs automáticos (US Wah, UK Wah, Auto-Wah e semelhantes) abrem mais nas notas fortes, como no jogo; o primeiro render de um tom com wah demora mais (cerca de minuto e meio por cada 3 min de música) e fica guardado.

- **Pista 3D: o braço da guitarra fica de pé, atrás das cordas**, transparente e virado para a câmara como no Rocksmith, com os trastes na vertical e os números por baixo das cordas. As notas continuam sempre à vista até baterem nas cordas.

- **O `.exe` também instala o vgmstream**: vem com os componentes extra, e em Definições → Software → Componentes extra há «Instalar só o vgmstream» (poucos MB), para quem não quiser o resto. A página Software diz se está instalado.

- **O `start.bat` instala o vgmstream sozinho** quando não o encontra (descarrega-o do GitHub do vgmstream), para Importar PSARC aproveitar o som que vem dentro do PSARC.
- **Importar um PSARC:** em **Mais ▾ → Importar PSARC** (ou largando o `.psarc` na página inicial), um `.psarc` passa a projeto: cada pista vira uma pista de um ficheiro Guitar Pro com as notas e técnicas do nível mais difícil, os compassos ficam onde tocavam no PSARC, e vêm os tons de cada pista, as mudanças de tom, a letra, a capa, o nome, o artista, o álbum e o ano. O áudio do PSARC usa-se quando o vgmstream está instalado; sem ele, a app pede a gravação. No fim, a app diz o que teve de mudar.
- **Ouvir um tom pelo seu equipamento:** o "Ouvir" de cada tom, e a partitura ao tocar com um tom, passam pelos pedais, pelo amplificador, pela coluna e pelos racks desse tom, montados pelo RockForge a partir dos botões de cada peça (ganho, graves, médios, agudos, tempo do delay, velocidade do chorus, reverb…) e na ordem do jogo. Dois tons feitos com equipamento diferente soam diferentes. Continua a ser uma aproximação: o som exato só existe no jogo.
- **Tons com os valores do teu jogo:** com o Rocksmith 2014 instalado, o RockForge lê do teu `gears.psarc`, no teu PC, como cada amplificador e pedal mexe no som: os efeitos que usa, os valores deles e a curva de cada botão. Com isso, 55 dos 63 amplificadores e 33 pedais e racks soam no "Ouvir" com a distorção, o tipo de distorção e o equalizador que o jogo lhes dá, e cada botão (ganho, graves, médios, agudos…) mexe neles como no jogo. O que é lido fica só na tua pasta de trabalho; nada do jogo entra no RockForge.
- **Os efeitos dos pedais também vêm do teu jogo:** chorus, flanger, vibe, phaser, tremolo, compressor, limitador, delays e reverbs passam a soar no "Ouvir" com os tempos, a realimentação, a velocidade, a profundidade e as misturas que o jogo lhes dá, e cada botão mexe neles pela curva do jogo. Com o jogo instalado, 90 dos 100 pedais e racks e 59 dos 63 amplificadores vêm agora do jogo. Ficam de fora os pedais de oitava/afinação e o noise gate, e o som de cada efeito continua a ser uma aproximação nossa.
- **As colunas do teu jogo:** sem um ficheiro de resposta a impulso teu, o "Ouvir" usa a resposta a impulso de cada coluna e microfone do teu Rocksmith (443 das 450 colunas), lida no teu PC. Cada microfone e posição soa diferente, como no jogo. Nada do jogo entra no RockForge; fica só na tua pasta de trabalho.
- **Wahs, filtros automáticos, noise gate e pedais de oitava do teu jogo:** os wahs abrem e fecham com a força com que tocas, como no jogo (e com Auto desligado, o botão Pedal move o filtro); o noise gate corta abaixo do limiar; os pedais de oitava e afinação tocam a voz que o jogo lhes dá (uma oitava abaixo, acima, um intervalo). 97 dos 100 pedais e racks vêm agora do jogo. Corrigido também: um botão de escolha (Auto, forma de onda) exatamente num valor lia o valor anterior.
- **Volumes mais perto do jogo:** cada microfone de coluna toca ao nível que o jogo lhe dá; o compressor e o limitador deixaram de subir o volume por conta própria (o do browser juntava ganho que o do jogo não tem); o reverb devolve a energia que recebe.
- **Tons do jogo menos distorcidos e sem som metálico; o volume das Notas volta a funcionar com um tom:** a distorção cortava o sinal antes de o moldar, o Volume do tom não era aplicado e as notas entravam muito mais fortes do que uma guitarra no cabo do jogo — os amplificadores limpos ficam limpos e os de crunch respondem à força com que se toca; o delay modulado já não faz oscilar a afinação; e o botão Notas passa a mudar o volume que se ouve.
- **Todos os tons ouvem-se ao mesmo volume na pré-visualização, e o Volume no jogo conta no sentido certo:** cada tom é medido uma vez e tocado a um volume de referência, com a diferença do seu "Volume no jogo" por cima (mais alto = mais forte); o Rhythm deixou de ficar quase inaudível ao lado do Lead, e o Lead deixou de ser uma parede de som. As notas sintetizadas têm um ataque mais suave, com menos chiado nos tons distorcidos.
- **Ouvir no Wwise do jogo:** com o Wwise 2013 instalado (o que o RS Toolkit usa), cada tom tem um segundo botão que toca a mesma frase pelos **efeitos do próprio jogo** — os amplificadores, pedais, iZotope Trash e McDSP FutzBox — com os valores dos teus botões, renderizada pelo teu Wwise no teu PC; a coluna é a do teu jogo. A primeira vez demora alguns segundos; depois fica guardada. As notas continuam a ser sintetizadas, e os wahs ficam onde os botões os põem.
- **Com o Wwise 2013 instalado, os tons ouvem-se só pelo jogo:** fica um único botão «Ouvir (Wwise do jogo)», e a partitura a tocar com um tom (o tique por nota e a fonte sintetizada) também é renderizada pelo teu Wwise, com o tom marcado em cada parte; a primeira vez demora cerca de um terço da duração da música e depois fica guardada. Podes dar uma gravação DI tua da guitarra ou do baixo para o «Ouvir» a tocar em vez das notas sintetizadas. Sem o Wwise, tudo fica como antes (a aproximação). Enquanto renderiza, uma barra mostra o progresso (tom e passo).
- **Som das colunas:** na página Tons (modo Avançado), podes dar uma resposta a impulso (um WAV gravado de uma coluna real, teu ou de licença livre) para todas as colunas ou só para uma; as colunas passam a soar muito mais reais. O ficheiro fica só neste browser.

### Correções

- **Definições → Software já não parece mostrar um erro quando não é:** o estado «por confirmar» passou a «Não verificável aqui», com a frase «Não é um erro: o RockForge não consegue ver isto a partir daqui. Se essa parte funciona, ignora.» Um utilizador pediu ajuda por causa dele, com tudo instalado.

- **Os títulos e as letras com «ã», «õ» ou «Í» já não aparecem com um quadrado no jogo:** a letra do Rocksmith não tem essas letras, por isso no `.psarc` passam a ir sem o acento («Não» → «Nao») — no nome da música, do artista, do álbum e na letra. O RockForge e os ficheiros do DLC Builder guardam o texto original, e a construção avisa quais letras foram trocadas. Reconstrói o projeto para o PSARC levar a correção.


- **A deteção da letra já não falha numa introdução sem voz:** o WhisperX adivinhava o idioma pelos primeiros 30 segundos da voz isolada, e numa introdução instrumental podia achar, por exemplo, que uma música em inglês era norueguesa, que já não tem modelo para acertar as palavras. Passa a adivinhar no trecho onde mais se canta; quando não há modelo para o idioma, a letra vem na mesma, com as palavras repartidas por cada linha. Um erro que não é da GPU já não é repetido noutra precisão nem na CPU, e a página diz o motivo verdadeiro em vez de «extra "lyrics" não instalado».
- **A deteção da letra volta a usar a GPU**: o WhisperX que o RockForge instala precisa do cuDNN 8 e o PyTorch para CUDA só traz o 9, por isso a transcrição na GPU rebentava sempre e passava para o processador. O `start.bat` e os componentes extra instalam agora o cuDNN 8 quando há placa NVIDIA (cerca de 690 MB), e se a GPU voltar a falhar o registo da deteção diz porquê. Depois de instalado, reativa a GPU em Definições.
- **Importar PSARC sem o vgmstream** já pede a gravação numa janela com o botão «Escolher a gravação»: antes só aparecia uma mensagem e a escolha do ficheiro não abria.
- **Importar do Songsterr voltou a funcionar** depois de o Songsterr passar a recusar («Access declined», 403) os pedidos do RockForge: o RockForge pede como a ferramenta guitar-pro-youtube-sync pede agora, e manda o código da revisão ao pedir os tempos dos vídeos. Se o Songsterr ainda recusar, abre-se uma janela do Songsterr e a importação continua por ela, como na verificação de pessoa.
- **Um projeto com uma deteção presa de uma sessão anterior já se apaga**: o RockForge diz porquê e oferece «Apagar mesmo assim».

- **«Paga-me um café» e «Dar uma estrela» voltaram à barra de cima da página inicial**, à vista, em vez de dentro do menu Mais.

- **Guitar Pro com as notas editadas:** uma nota um pouco antes de uma barra de compasso ficava uma semicolcheia mais cedo (até 170 ms numa música lenta) em vez de cair no início do compasso seguinte; e uma dobra com um só ponto no fim da nota (a forma normal de uma subida) fazia a exportação falhar.
- **Os projetos ficam em Documentos, não em Transferências:** a pasta onde o RockForge guarda os ficheiros dos projetos passa a ser `Documentos\RockForge`. Estava em `Transferências\RockForge`, uma pasta que as pessoas e o próprio Windows (o Sensor de Armazenamento) esvaziam, e com ela iam os ficheiros de todos os projetos. Uma pasta que ainda esteja em Transferências passa para Documentos sozinha no primeiro arranque.
- **Projeto sem ficheiros:** um projeto cuja pasta foi apagada ou esvaziada já não aparece como "Pronto a jogar" nem abre uma partitura vazia: o cartão diz "Ficheiros em falta" e a página do projeto diz onde estavam e o que fazer.
- **Ghost notes não contam para a pontuação:** uma ghost note do Guitar Pro (o "(5)") passa a ser uma nota que o jogo mostra mas não pontua, como nas músicas do próprio jogo. Até aqui era tocada e contada como qualquer outra.
- **Acordes repetidos como nas músicas do jogo:** num riff rápido do mesmo acorde, o primeiro aparece inteiro e as repetições aparecem como moldura vazia, a forma que o jogo usa. Antes, nos PSARC feitos de Guitar Pro, as repetições iam marcadas como "alta densidade", algo que as músicas do Rocksmith 2014 não usam (só as que vieram do Rocksmith 1).
- **Taps, dedos e vibrato:** um tap leva a marca de mão direita e uma nota com dedo indicado leva a marca de mão esquerda, como nas músicas do jogo. O vibrato largo do Guitar Pro fica mais largo do que o normal, e o XML deixou de escrever um vibrato de profundidade 1 (que o DLC Builder transformava num vibrato quase nulo).
- **Fim das hand shapes e das âncoras como nas músicas do jogo:** o fim de cada forma da mão passa a contar com todas as notas do último instante (uma corda solta ao lado de uma nota esticada já não a encurta), e uma nota que soa para lá da forma termina-a no seu fim, como nos ficheiros do próprio jogo, em vez de -1. Uma âncora que acaba num slide sem altura termina no ataque desse slide. Medido em 4 733 pistas oficiais: 99,2 % das formas da mão e 97,9 % das âncoras com notas iguais às do jogo (eram 96,3 % e 97,5 %). Vale para os PSARC feitos de Guitar Pro e de XML.

## [0.12.0 beta 17] — 2026-12-19

### Novidades

- **PSARC a partir de XML do Rocksmith:** em **Mais ▾ → PSARC a partir de XML**, os ficheiros de uma música que já existe como XML do Rocksmith (os XML dos arranjos, da letra e das luzes, o `.wem` e, para os tons e a capa, o PSARC de onde vieram) juntam-se num PSARC novo. As notas, todos os níveis de dificuldade e as frases vão tal como estão nos XML. A página diz o que é cada ficheiro, avisa quando um é de outra música e deixa descarregar o PSARC ou instalá-lo no jogo. Cada acorde aparece com as notas dentro da moldura, e só as repetições do acorde que a mão já segura ficam como moldura vazia, como nas músicas do jogo.
- **Capa a partir do vídeo do YouTube:** quando o projeto sabe qual é o vídeo do YouTube da música (o do Songsterr, o áudio do YouTube de um ficheiro GP8, ou um link teu), a imagem desse vídeo entra na lista de capas, cortada ao centro em quadrado e sem as barras pretas. Na página Capa há um campo para o link do vídeo, já preenchido nos projetos criados com um.

### Correções

- **Números dos trastes nas notas:** os PSARC do RockForge passam a mostrar o número do traste nas notas como as músicas do próprio jogo: quando um traste aparece de novo no ecrã (ou ao fim de 3 segundos, ou quando a mão muda de posição). Até aqui, nos PSARC feitos a partir de Guitar Pro, nenhuma nota levava número.

## [0.12.0 beta 16] — 2026-12-14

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

## [0.12.0 beta 15] — 2026-12-10

### Novidades

- **Pista 3D com mais realismo, efeito a efeito.** Na barra da pista 3D há um menu novo,
  **Gráficos**, com seis efeitos que ligas e desligas um a um:
  - **brilho real**: a luz das notas, das cordas e de cada acerto espalha-se à volta;
  - **materiais que refletem**: trastes de metal, cordas graves enroladas, madeira com relevo,
    madrepérola;
  - **cordas que vibram**: do traste tocado até ao fim, e num bend o dedo puxa a corda;
  - **notas em gema 3D**: sólidas, com relevo, verniz e sombra na pista;
  - **palco e luzes**: projetores que mudam de cor a cada secção e piscam com as notas;
  - **câmara viva**: segue a mão com suavidade e aproxima-se um pouco nos acordes.

  Vêm todos desligados — a pista fica como sempre foi — e a escolha fica guardada. **Todos**
  liga-os de uma vez. Num computador mais lento, deixa desligados o brilho e o palco.
- **"Tocar" também na pista 3D.** Com a guitarra ligada e a pista 3D aberta, cada nota avaliada
  acende-se nas cordas, nas cores da partitura: anel verde certa e a tempo, amarelo cedo ou tarde
  (com os ms), vermelho errada (com a nota ouvida), vermelho tracejado falhada; num acorde, cada
  corda leva a sua. Em cima, à esquerda, a **Sequência** conta as notas certas seguidas, com a
  percentagem de acerto e a melhor sequência, e aos 10, 25, 50 e 100 seguidas aparece um aviso.
- **Subir a velocidade no trecho A–B**, como o Riff Repeater do Rocksmith. No painel **Tocar**,
  com um trecho marcado com A e B: escolhe onde começar (50–95%) e até onde ir, e o trecho repete
  com a velocidade a subir 5% ou 10% a cada passagem — quando acertas a percentagem escolhida das
  notas (70–100%, com a guitarra ligada) ou a cada 1, 2 ou 3 passagens (sem guitarra). Por baixo
  diz como correu cada passagem. A velocidade de reprodução ganhou 95, 85, 65 e 55%.
- **Dificuldade de cada frase na pista 3D.** Com **O que vai para o jogo (.sng)** escolhido, um
  gráfico por baixo da pista mostra cada frase com a altura do seu nível máximo, como o gráfico do
  Riff Repeater, com o nível escolhido numa linha (a azul as frases que chegam lá, a cinzento as
  que ficam no seu máximo), onde a música vai e, por cima, a frase e o nível em que toca. Clicar
  numa frase leva a música ao início dela, e na pista a linha de cada frase diz o nível em que
  toca e o máximo dela.

### Correções

- **Tocar com o trecho A–B: as notas mesmo antes do B ficavam sem avaliação.** Quando a música
  voltava ao A, a nota (ou notas) nos últimos ~0,2 s antes do B nunca levava marca, em nenhuma
  passagem. Agora é avaliada antes do salto.

## [0.12.0 beta 14] — 2026-11-30

### Novidades

- **Modo Simples para a aplicação toda.** Na barra de cima do projeto (e em **Definições →
  Geral → Nível de detalhe**) escolhes **Simples** ou **Avançado**. Simples mostra só o que é
  preciso para levar uma música ao jogo; Avançado mostra todas as ferramentas, como até agora.
  Quem começa a usar o RockForge começa em Simples; quem já o usava fica em Avançado. Nada se
  perde ao mudar.
- **O próximo passo, na barra do projeto.** Em vez da etiqueta "Falta: …", um botão diz uma
  coisa a fazer a seguir: sincronizar com a gravação, escolher os tons (opcional), pôr uma capa
  (opcional) e instalar no jogo. Um clique leva-te lá; a seta mostra o caminho todo e deixa
  saltar um passo opcional. Os cartões da página inicial dizem o mesmo próximo passo.
- **Página inicial mais simples.** Quem abre o RockForge pela primeira vez vê um cartão de
  boas-vindas com duas entradas: o projeto de exemplo com o tutorial, ou um projeto novo.
  Importar projeto, Lote, Projeto de exemplo, o café e a estrela passaram para o menu **Mais**.

## [0.12.0 beta 13] — 2026-11-21

### Novidades

- **Suavizar os tempos de um vídeo do Songsterr.** Os tempos de compasso que o Songsterr guarda
  para um vídeo são marcados à mão, e às vezes um fica fora do sítio: o compasso anterior fica
  curto, o seguinte comprido, e as notas desse compasso chegam cedo ou tarde. Com **Suavizar os
  tempos do vídeo** ligado (no passo 3 do novo projeto, ou em **Exportar → Opções da
  construção**), uma marca fora do sítio entre duas vizinhas que batem com o andamento da tab
  passa para onde a tab a põe. Uma mudança de andamento verdadeira fica como está, e os avisos
  dizem que compassos mudaram. Vem desligado.

### Correções

- **O X de uma corda abafada fica dentro do acorde.** A tab guarda um traste para cada nota
  abafada, e muitas vezes não tem nada a ver com o acorde (numa oitava 10 X 12, o X vinha no
  traste 5). O jogo desenha o X nesse traste, fora do acorde. Agora uma corda abafada num acorde
  fica no traste mais baixo do acorde, onde o indicador a abafa. Reconstrói a música para o ver
  no jogo.

## [0.12.0 beta 12] — 2026-11-17

### Novidades

- **Abrandar sem mudar o tom.** Na Partitura, **Áudio ▾ → Ouvir melhor → Ao abrandar, manter
  o tom** (ligado por omissão): com a velocidade abaixo de 100 %, a música fica mais lenta sem
  ficar mais grave, e o cursor e as notas continuam onde a música está.
- **Filtro na reprodução**: no mesmo sítio, ouvir só os graves, só os médios ou só os agudos
  da música, com a frequência ajustável — ajuda a ouvir o tempo ou o ataque de cada nota ao
  sincronizar. A ideia veio do editor Charter.
- **Compassos a mais ou a menos.** Em **Sincronização → Mais opções**, quando a tab tem um
  compasso (ou um tempo) que a gravação não tem, ou lhe falta um: inserir um compasso vazio,
  remover um compasso, ou inserir/remover um só tempo. Tudo o que vem depois anda esse tempo e os
  compassos à volta mantêm o andamento, em vez de um compasso esticado. Pode ser feito em todas
  as pistas de uma vez. Reconstrói o projeto logo; desfaz-se com a versão anterior.
- **Arrastar as linhas de compasso.** No modo **Arrastar**, a linha de um compasso arrasta-se
  para onde ele começa na gravação: os compassos entre as correções vizinhas mudam de andamento,
  e os BPM novos aparecem ao lado da linha enquanto arrastas. Com **Shift**, tudo o que vem
  depois anda com ela. Fica pendente como as outras correções (Ctrl+Z desfaz).

### Correções

- **As notas abafadas (X) já não aparecem como trastes:** num acorde com uma corda abafada, o
  braço da guitarra por baixo da partitura mostrava essa corda acesa no traste que o ficheiro
  guarda para ela, como se fosse para tocar. Agora mostra um X cinzento, como a partitura e a
  pista 3D. E o nome do acorde deixa de contar a corda abafada: uma oitava como 6 X 8 já não
  aparece como "A#5" por causa de uma nota que não se toca (na partitura e no jogo).

## [0.12.0 beta 11] — 2026-11-14

### Correções

- **Um slide de entrada já não transforma a nota anterior num slide:** quando a tab marca um slide para dentro de uma nota (como "8 /12"), a nota palhetada antes dela passava a um slide até ao alvo (o 8 deslizava até ao 12), coisa que a tab não tem. Agora a nota anterior fica como está. Quando há espaço antes da nota, o slide de entrada continua a ser uma nota curta uns trastes abaixo, agora ligada ao alvo, para o jogo mostrar um só ataque a deslizar até ele. Quando não há espaço, a nota fica simples. Reconstrói a música para ver a mudança.

- **Mudar uma nota de corda ou de traste já não deixa a antiga no sítio:** se na mesma reconstrução (ou numa seguinte) também acertavas a sincronização, a nota antiga continuava na partitura e a nova ficava no tempo de antes da correção. Agora as edições de notas acompanham a sincronização, como as secções e as mudanças de tom. Ao arrastar uma nota só para outra corda, um pequeno desvio do rato para o lado já não lhe muda o tempo. Num projeto onde isto já aconteceu, apaga em "Notas ▾" → "Limpar esta pista" e refaz a edição.

- **Editar uma nota já não lhe tira o tremolo nem o harmónico pinch:** em "Editar notas", mudar só o traste (ou a duração) de uma nota com tremolo picking ou harmónico pinch tirava-lhe essa técnica na reconstrução, porque o editor não as recebia. Agora a nota guarda todas as técnicas que tinha e que a janela de edição não mostra, e a pauta passa a marcá-las (**T.P.** e **P.H.**), tal como a pista 3D. O let ring de um arpejo também fica quando se edita uma das notas.

## [0.12.0 beta 10] — 2026-11-11

### Correções

- **O Songsterr volta a deixar importar tabs ("Access declined"):** o Songsterr passou a recusar com um 403 ("Access declined") os pedidos que não parecem vir de um browser, e a importação de tabs e a procura de vídeos falhavam. O RockForge passa a pedir como um browser pede, como fez a ferramenta guitar-pro-youtube-sync para o mesmo erro. Se a recusa se mantiver, a mensagem diz em que endereço foi e o que tentar (mais tarde, ou o `.gp` exportado do Songsterr). Uma tab por publicar continua a ser recusada logo.

- **Um acorde com uma corda abafada já não sai todo abafado no jogo:** quando o ficheiro GP marca uma só corda de um acorde como abafada (o X da tablatura), o `.psarc` abafava o acorde inteiro, e no jogo apareciam só X. Agora só essa corda vai abafada. A pauta também mostra essas notas como **X** (antes apareciam como uma nota normal), e a edição de nota tem **Abafada (X)** para a desmarcar. "Verificar PSARC" aponta esta falha nos `.psarc` construídos antes: reconstrói-os.

## [0.12.0 beta 9] — 2026-11-09

### Novidades

- **A tua guitarra e o teu baixo:** em Definições → **Tons e IA** dizes que captadores tens, a força deles e o nome do instrumento. Os tons com distorção que a deteção e as sugestões propõem passam a vir ajustados para eles (captadores fortes ou ativos com menos ganho e o noise gate um pouco mais fechado; single coils e P90 com o noise gate mais fechado por causa do ruído; uma guitarra fraca com um pouco mais de ganho), com uma marca que diz o que mudou. É uma regra prática, não uma medição: confere de ouvido.

- **Descrever o som:** no editor de tons, escreves em poucas palavras o som que queres ("crunch dos AC/DC") e o RockForge faz um tom com o equipamento do jogo. Funciona com um assistente ligado (abaixo) ou copiando o pedido para o ChatGPT e colando a resposta.

- **Perguntar à IA sem copiar e colar:** em Definições → Tons e IA ligas um assistente — **OpenRouter** (entras com a tua conta; há modelos grátis), **Google Gemini** (a tua chave) ou **Ollama** (um modelo no teu computador, sem internet). Depois, **Perguntar à IA** em "Importar tons de um texto" e em "Descrever o som" envia o pedido e lê a resposta. Antes de um modelo pago diz quanto deve custar e pergunta. A chave fica só no teu computador e nada é pedido até carregares no botão.

### Correções

- **Um tab do Songsterr já não fica no andamento do baixo:** às vezes só a pista do baixo chegava a descarregar e a música inteira ficava com o andamento dele, que no Songsterr muda quase a cada compasso; o resto da música desacertava da gravação. Agora cada pista é pedida pelo número com que o Songsterr a guarda, e nos dois sítios onde pode estar, por isso chegam todas. As repetições com finais diferentes (1.ª e 2.ª vez) também passam a ser lidas: cada final toca na sua passagem. (GitHub #26)

## [0.12.0 beta 8] — 2026-11-08

### Novidades

- **Ver na Pista 3D o que vai para o jogo:** na barra da Pista 3D, **O que vai para o jogo (.sng)** mostra a pista como ficou no `.psarc` construído, em vez da partitura, com um **Nível** de dificuldade: cada frase nesse nível, ou no seu máximo quando não chega lá, como o jogo a mostra a quem toca nesse nível, com as âncoras da mão e as frases do ficheiro. Serve para ver as notas e os níveis sem abrir o jogo; mostra a última construção e não substitui tocar a música no jogo.

## [0.12.0 beta 7] — 2026-11-08

### Novidades

- **Projeto de exemplo e tutorial:** na página inicial, **Projeto de exemplo** cria uma música inventada cuja gravação começa tarde, é mais lenta do que a tab e acelera no compasso 9. O Guia tem agora um tutorial que a sincroniza passo a passo, com os valores certos para confirmares cada passo, e o cartão "Como sincronizar" liga para ele.

- **Um PSARC sem um instrumento:** em Exportar → Opções da construção, **Gravação** passa a ter "Sem: Baixo" (ou guitarra, voz…), para tocares esse instrumento por cima do resto da música. O RockForge junta os outros instrumentos separados e usa essa mistura como áudio; a música ganha "(sem baixo)" no título e fica no jogo ao lado da versão completa. Precisa de "Separar instrumentos" antes. A separação nunca é perfeita: pode ouvir-se um resto do instrumento tirado.

- **Sincronização mais simples:** o inspetor Sincronização tem agora **Simples** e **Avançado**. Em Simples (o habitual) ficam só as ferramentas que a maioria das músicas precisa, com um guia **Como sincronizar** em quatro passos: início, andamento, corrigir onde foge, aplicar e confirmar. Cada passo leva-te ao cartão certo. O resto (pista principal, sincronização automática, ataques da gravação, os modos Marcar, Excerto, Mover seguintes e Alinhar compasso) fica em Avançado, e nenhuma correção se perde ao mudar.

- **Cada tom tem o seu volume na página Tons:** os cartões em «Tons do projeto» têm agora «Volume no jogo» (maior = mais alto), sem ser preciso abrir o editor de tons. Nas Definições, o volume alvo diz que é o da gravação, não o dos tons, e que só conta nos projetos que reconstruíres depois de guardar. (GitHub #24)

### Correções

- **O capo de um tab do Songsterr já entra:** o Songsterr conta os trastes a partir do capo, como o Guitar Pro, mas a importação ignorava-o, e um tab com capo 2 tocava dois meios-tons abaixo. Agora o capo passa para o ficheiro Guitar Pro que o RockForge escreve e os trastes ficam contados a partir da pestana, como no resto do programa. Um capo que não seja um traste válido é ignorado e o aviso diz isso.

- **Pista 3D:** deixa de desenhar quando a página ou o painel não está à vista, e a nota que está exatamente na posição em pausa (num clique num compasso, por exemplo) volta a brilhar ao carregar em Tocar.
- **PDFs e imagens de tabs:** um algarismo que não é ASCII ("²", "①") no PDF ou lido por OCR já não interrompe a importação, e uma imagem PNG em tons de cinzento de 16 bits já não é lida quase toda a branco.

- **Um tab do Songsterr já não sai com o andamento de outra parte:** cada parte de um tab do Songsterr traz o seu próprio andamento, e o RockForge usava o da primeira pista que importava. Num tab cujo baixo muda de andamento quase em cada compasso, as notas do compasso 7 apareciam mais cedo do que no `.gp` do mesmo tab. Agora usa o andamento da parte mais longa (a primeira, num empate), mesmo que seja a bateria, e diz qual usou quando as partes não concordam. (GitHub #26)

- **Os palm mutes de um tab do Songsterr já entram:** o Songsterr pode marcar o palm mute no tempo (beat) e não em cada nota, e o RockForge só o procurava na nota. Esses palm mutes perdiam-se na partitura e no `.psarc`. Agora valem para todas as notas do tempo. Também passam a entrar o tapping, o tremolo picking, o sentido da palhetada (para baixo / para cima) e os harmónicos escritos de outra forma. (GitHub #23)

- **Uma versão reconstruída durante uma deteção já se pode apagar:** se reconstruísses o projeto enquanto separava instrumentos ou detetava tons ou letra, a versão nova ficava presa em «a correr» e apagá-la dava sempre erro. Agora começa sem esse estado. E, na aplicação (`.exe`), uma construção ou deteção que ficou a meio porque a aplicação fechou passa a dizer isso mesmo quando voltas a abrir, em vez de ficar à espera para sempre.

- **Fechar a aplicação com trabalho a meio fecha mesmo:** depois de responderes «Sair mesmo assim?», o `.exe` continuava a correr sem janela até acabar o trabalho que tinha em fila, e abri-lo outra vez nesse tempo punha dois RockForge na mesma base de dados.

- **As edições da pista Lead já não se perdem ao juntar ou tirar a pista Rhythm:** sozinha, a pista Lead é construída como Combined; com uma Rhythm, como Lead. Ao mudar isso em «Editar info», as notas editadas, a sincronização, as posições da mão, os tons e a afinação dessa pista deixavam de se aplicar, sem aviso. Agora passam para o nome novo.

- **As pistas de guitarra já não ficam com um tom de baixo:** se só tivesses usado um tom de baixo da deteção de tons, as pistas de guitarra levavam-no como tom. Agora cada pista só usa os tons do seu instrumento.

- **«Sincronizar com a gravação» já não cola as palavras:** uma palavra dividida em sílabas colava-se à anterior («she loo- king» passava a «shelooking») no texto que vai ser alinhado com a gravação.

- **As teclas da partitura só funcionam na Partitura:** com notas selecionadas, o Backspace apagava-as mesmo estando nos Tons, nas Definições ou num diálogo; Ctrl+C/V não deixavam copiar texto dessas páginas e o Espaço tocava a música dentro de um diálogo.

- **Os acordes repetidos aparecem bem em todos os níveis de dificuldade:** num riff com o mesmo acorde repetido, os níveis mais fáceis podiam mostrar só os traços condensados, sem nunca desenhar o acorde. Agora o primeiro acorde de cada série aparece inteiro em todos os níveis.

- **Uma falha na pré-escuta já não deita fora o `.psarc`:** se o Wwise convertesse a música mas não o excerto da pré-escuta, ficavas sem `.psarc`. Agora a pré-escuta usa a música inteira e o `.psarc` é criado.

- **Um Wwise 2025 já não passa por suportado:** a versão do Wwise era lida do caminho inteiro, por isso um Wwise 2025 dentro de uma pasta como `Jogos2022` contava como 2022. Agora conta o nome da pasta do próprio Wwise.

- **Um CDLC estranho já não para a recolha de tons:** um manifesto com um valor em falta (um botão sem valor, por exemplo) num só ficheiro da pasta `dlc` fazia falhar a leitura inteira em «Tons das tuas músicas». Agora esse valor fica por omissão e as outras músicas são lidas.

- **Desligar o contador de instalações apaga mesmo os dados:** o pedido para apagar o que foi enviado só era feito uma vez; sem rede, nunca mais era repetido. Agora é repetido em cada arranque até o servidor responder.

- **Um ficheiro GP com números impossíveis é recusado com uma mensagem:** um `.gp` (GP7/8) com um compasso de 0/4, 4/0 ou 1 000 000/4, ou um andamento de 0, dava um erro sem explicação — e o último ficava a carregar para sempre. Um GP5 com um compasso sem tempos falhava a construção com uma divisão por zero. Agora o assistente diz logo qual é o problema.

- **Um `.psarc` estranho na pasta `dlc` já não gasta memória a mais:** ao ler os tons das tuas músicas, um bloco do arquivo podia descomprimir-se em dezenas de MB (um ficheiro feito de propósito chegava a 141 MB num só bloco). Cada bloco fica agora no tamanho de um bloco, e um arquivo incoerente é dado como ilegível.

- **Colar um texto enorme em «Importar tons de um texto» responde logo:** um texto cheio de chavetas abertas podia deixar o pedido a trabalhar durante minutos. Agora a procura do bloco de tons tem um limite e responde de imediato.

- **Uma pista com mais de sete cordas vinda do Songsterr é deixada de fora e dita:** o GP5 guarda até sete cordas, e as restantes desapareciam sem aviso. Agora a pista aparece nas pistas não incluídas, com o número de cordas. Um compasso como 200/4 já não dá erro.

- **Os nomes das pistas e os valores dos tons são verificados:** um nome de pista que a aplicação não cria (vindo de um pedido feito à mão) era guardado no projeto, e um botão de um tom com valor NaN ia parar ao manifesto do jogo, que deixava de ser JSON válido. Ambos são agora recusados.

- **Com o Redis parado, o projeto diz o que se passa:** sem fila de tarefas, criar ou reconstruir um projeto dava erro e o projeto ficava «pendente» para sempre. Agora fica marcado como falhado, com a indicação para confirmar que o Redis e o worker estão a correr; uma deteção fica «indisponível» com essa linha no registo.

- **Vários erros sem explicação passaram a mensagens:** um link de capa malformado (`http://[::1`), um ano gigante em «Editar info», um número enorme num ficheiro de sincronização, um `.psarc` ou um bundle apagados à mão do disco, uma resposta cortada a meio do LRCLIB ou do iTunes, um ficheiro GP guardado que já não se consegue ler, e um projeto `.rfproj` com a deteção de tons ou a linha de voz num formato errado davam erro 500. Agora cada um é recusado com uma mensagem.

- **Uma secção chamada «noguitar» já não desaparece:** o marcador final que a aplicação acrescenta tem esse nome, e todas as secções com esse nome eram tiradas ao ler a partitura, por isso uma secção tua com esse nome perdia-se na reconstrução seguinte. Agora só sai a última.

- **O bend de uma nota curta mantém a sua curva:** uma nota com bend e sem duração perdia a curva (subir e voltar, por exemplo) ao ser lida de volta para o editor.

- **Uma nota de ornamento cantada no início de um compasso já tem a sua sílaba:** num GP5, a nota de ornamento antes do primeiro tempo de um compasso ficava com duração zero na linha de voz e a sílaba soava com a nota seguinte. Agora começa no compasso anterior, como a nota da pauta.

- **O jogo e o DLC Builder veem as mesmas técnicas de acordes:** o manifesto não reconhecia um power chord tocado em arpejo rápido (cordas a 10 ms umas das outras), e o XML dizia que havia power chords e acordes abertos em qualquer pista com acordes. Agora os dois usam a mesma regra.

- **Com palavra-passe (Docker), um envio sem credenciais é recusado antes de ser recebido:** um ficheiro enviado sem a palavra-passe era gravado por inteiro em disco antes de receber a recusa. Agora a recusa sai logo, sem ler o ficheiro.

- **Um ficheiro LRC enorme é recusado:** o LRC enviado no assistente aceitava até 500 MB, que iam para a memória e para a base de dados. Agora o limite é o de uma letra (800 KB).

- **A pista 3D já não gasta cada vez mais memória num loop A–B:** as formas das notas eram feitas de novo em cada passagem e só eram libertadas ao mudar de música. Agora cada nota liberta as suas quando sai de vista.

- **O braço e o tom em uso pesam menos durante a reprodução:** o braço percorria todas as notas da música a cada imagem, e o rótulo do tom em uso era reescrito 60 vezes por segundo. Agora só se refazem quando algo muda.

- **A duração da gravação lê-se da mesma forma em todo o lado:** 196,9 s aparecia como 3:17 nos resultados da letra online e como 3:16 debaixo da partitura.

## [0.12.0 beta 6] — 2026-11-04

### Novidades

- **Uma barra de progresso nova na construção:** em «Estado e exportar», os passos deixaram de ser pastilhas com nomes técnicos (`parse_gp`, `build_arrangements`…). Agora vês o passo em curso por extenso, «Passo 2 de 6» e a percentagem, uma barra que avança (verde no fim, vermelha se falhar) e os seis passos ligados por uma linha: ✓ nos feitos, um anel a rodar no atual, ✕ no passo onde falhou. O estado no topo do projeto também diz o passo por extenso.

- **O baixo separado é medido na deteção de tons:** com a ajuda de quatro baixos reais enviados por um utilizador, o «Detetar tom» passou a ouvir o baixo separado. Quando soa muito distorcido, os tons de baixo aparecem do distorcido ao limpo; senão, do limpo ao distorcido, como até aqui. Só distingue um baixo muito distorcido do resto (um overdrive ligeiro lê-se como limpo), por isso continua sem percentagem: ouve e escolhe. (GitHub #16)

### Alterado

- **O contador de instalações mudou de servidor:** quem disse que sim passa a ser contado num servidor do projeto no Netlify, em vez do Supabase. Continua a ser só um número ao acaso, a versão, o tipo de instalação e o sistema, sem endereço IP, e desligá-lo continua a apagar o que foi enviado. As contagens que já existiam foram copiadas.

## [0.12.0 beta 5] — 2026-11-03

### Novidades

- **A forma do bend no editor de notas:** além de quanto sobe, escolhes se sobe ao longo da nota, sobe e fica, sobe, fica e volta, ou é um pré-bend (que pode voltar), e os segundos em que começa a subir, chega ao alto e volta. Na partitura, uma linha verde-água sobre a cauda mostra a forma, e a pré-escuta faz o bend soar. (GitHub #21)

### Correções

- **Um bend posto no editor de notas não ficava na música:** guardava-se a quantidade mas a nota não era marcada como bend, por isso não aparecia na partitura e a reconstrução escrevia-a sem bend. Agora fica marcada, aparece e ouve-se — e os bends que vêm do ficheiro Guitar Pro também se ouvem na pré-escuta. (GitHub #21)

- **O Songsterr recusava todas as tabs com um 403:** o mesmo endereço abria no browser, mas o pedido do RockForge era recusado por uma página à frente da API. Quando isso acontece, o RockForge pede outra vez como um browser pede; se mesmo assim for recusado, a mensagem diz que a resposta veio de uma página de proteção e não do Songsterr, e sugere o ficheiro `.gp` exportado do Songsterr. Ainda não foi experimentado contra o Songsterr real. (GitHub #22)

- **Tons de baixo sempre distorcidos:** «Detetar tom» propunha para o baixo tons quase sempre com distorção, mesmo para um baixo limpo, porque a medida usada (feita para a guitarra) dava praticamente o mesmo valor a um baixo limpo e a um distorcido. Os quatro tons de baixo aparecem agora do limpo ao distorcido, sem percentagem e cada um com **Ouvir (aproximação)**: não são medidos na gravação, ouve-os e escolhe. (GitHub #16)

## [0.12.0 beta 4] — 2026-11-02

### Novidades

- **AppID das músicas, à tua escolha:** o Rocksmith só mostra uma música se tiveres o DLC cujo AppID ela leva. Os `.psarc` levavam sempre o de «Drops of Jupiter» (Train), que já não se vende; agora levam por omissão o de «Cherub Rock» (Smashing Pumpkins, 248750), o habitual nas CDLC, e em **Definições → Geral → AppID das músicas** escolhes outro: **Ler a pasta dlc** lista os AppID das músicas da tua pasta `dlc`, os teus DLC primeiro, ou escreves o número. Vale para os `.psarc` construídos a partir daí: reconstrói os projetos que já tens. Se as tuas músicas deixarem de aparecer no jogo depois de atualizar, escolhe ali «Drops of Jupiter» (492989) ou outro DLC teu.

## [0.12.0 beta 3] — 2026-11-02

### Novidades

- **Tons de baixo na deteção de tons:** com um arranjo de baixo, o **Detetar tom** lê também o baixo separado (o Demucs já o separa ao mesmo tempo que a guitarra) e propõe tons de baixo — limpo, com corpo, overdrive e distorção, com equipamento de baixo do jogo — ordenados pela semelhança com o baixo gravado. "usar" põe o tom escolhido só no arranjo de baixo. E um tom de guitarra deixou de poder ir para o baixo: com os tons do baixo no ecrã, "usar" num tom de guitarra é recusado e diz porquê.
- **Ouvir um tom (aproximação):** os tons do projeto, o editor de tons, a biblioteca e os tons das tuas músicas têm um botão ▶ **Ouvir (aproximação)** que toca uma frase curta — um riff de guitarra, ou uma linha de baixo para um tom de baixo — com o carácter do tom: limpo, crunch ou distorção, escuro ou brilhante. Serve para distinguir tons numa lista grande. **Não é o som real do tom**: o RockForge não simula amplificadores; o som verdadeiro só existe no jogo (ou no DLC Builder).

### Correções

- **Tab do Songsterr que acabava antes da gravação:** as repetições marcadas no Songsterr (uma secção que se toca várias vezes) eram ignoradas, por isso cada secção repetida tocava uma só vez, faltavam compassos e o arranjo acabava antes da música. Agora as repetições entram no ficheiro GP e cada secção toca as vezes que a tab diz; os avisos da importação dizem quantos compassos estão escritos e quantos se tocam. Finais alternativos (1.ª/2.ª vez) ainda não são lidos do Songsterr — se a tab os tiver, confirma esses compassos. Num projeto já criado, importa de novo a tab pelo link do Songsterr.
- **Notas fora do sítio numa tab importada do Songsterr:** algumas notas a seguir a pausas com ponto tocavam cedo demais (por exemplo, um acorde no fim de um compasso aparecia a meio), porque o ponto de algumas pausas se perdia na conversão. Agora cada tempo dura o que o Songsterr toca. Num projeto já criado, importa de novo a tab pelo link do Songsterr.
- **"Ler a pasta" dos tons parava com "Access is denied":** um ficheiro ou uma pasta sem permissão de leitura dentro da pasta dlc parava a leitura toda, e como os ficheiros são lidos por ordem de nome, a lista só mostrava os artistas até ali (de A a T, por exemplo). Agora o que não se consegue ler fica de fora, é contado, e a leitura continua até ao fim.
- **Pausa de vários compassos com "x19" num PDF:** ao importar um PDF (exportado de um editor, com texto), um compasso vazio com "x19" por cima conta agora como 19 compassos de pausa; antes contava como um, e o resto da música ficava esses compassos mais cedo. Num PDF digitalizado (imagem) ainda não é lido. A correção é do conversor PDF-to-GP5, que o RockForge usa.
- **O jogo saltava a introdução quando o compasso 1 começa tarde:** se o primeiro compasso da partitura só começa muito depois do início da gravação (um PDF cuja pausa de vários compassos — "x19" — não foi lida, ou um ficheiro que começa na primeira nota), o jogo começava a música nesse compasso e os segundos antes dele ficavam de fora. Agora, quando o compasso 1 começa mais de 8 s depois do início, a grelha de tempos continua para trás até ao início da gravação, e a música toca desde o princípio. Os números dos compassos não mudam. Para um projeto já criado, basta reconstruir.

## [0.12.0 beta 2] — 2026-11-02

### Novidades

- **Slides no editor de notas, à vista e a ouvir:** na pop-up de uma nota (modo **Editar notas**), **Slide para** tem agora **Slide até ao traste** ou **Slide sem altura (para fora)**, e **Dura (s)** escolhe quanto tempo demora a deslizar — mais curto do que o sustain, a nota chega ao traste e fica a soar lá até ao fim (uma nota de slide ligada a uma nota mantida, como no Rocksmith). **Ligar à nota seguinte** faz uma nota continuar na seguinte da mesma corda sem palhetar. Na partitura, o slide é uma linha até ao fim do sustain com o traste de chegada (tracejada quando é sem altura), e as notas da pré-visualização e a fonte sintetizada deslizam até à altura de chegada.
- **Mais afinações, e uma personalizada:** em **Editar info**, a afinação de cada pista tem agora C# Standard, B Standard, Drop A#, Drop A, Double Drop D, DADGAD, Open D, Open G, Open E, Open C e Open A, e **Personalizada…**, que mostra uma nota para cada corda para escolheres qualquer afinação. Quando importas um PDF, o passo 2 do assistente diz que afinação foi lida em cada pista — uma tab que não a imprime fica em standard.
- **Fim da música:** na Partitura → Sincronização → Mais opções, **Fim da música** escolhe o segundo da gravação em que o jogo acaba a música (**= cursor** marca-o onde está o cursor). Vazio, a música vai até ao fim da gravação. Nunca acaba antes da última nota.

### Correções

- **LRC com tempo em cada palavra:** um LRC que traz o tempo de cada palavra (`[00:41.81]<00:41.81>She's <00:42.30>got …`) mostrava "<00:41.81>She's" na letra e espalhava as palavras por igual pela linha. Agora cada palavra começa no seu tempo e dura até à seguinte (ou até ao tempo que fecha a linha), e uma sílaba separada por um tempo fica ligada à palavra. Vale para um LRC carregado, escolhido no assistente ou encontrado online. Um projeto criado com um destes LRC mostra a letra certa depois de atualizar; reconstrói para a levar ao jogo.
- **Um projeto só de baixo em A220 não reconstruía:** com o baixo escrito em A220 (escolhido em Editar info, ou sozinho numa afinação abaixo de −4 meios-tons), qualquer **Aplicar e reconstruir** era recusado com "cent_offset … greater than or equal to -50": o desvio da afinação era lido do baixo como −1200, que é a forma de escrever o A220, e não um desvio da gravação. Agora lê-se o desvio da gravação, e o A220 mantém-se.
- **O Rocksmith fechava ao tocar certas músicas:** duas notas na mesma corda a menos de 30 ms uma da outra (um slide rápido para a nota em que acaba, uma tercina de fusas num andamento rápido) eram juntas num "acorde" com uma ligação e um slide que não apontavam para nada, e o jogo fechava ao carregar em tocar. Dependia do andamento, por isso parecia ligado a uma mudança de tempo num compasso em /8. Agora são duas notas ligadas, como no DLC Builder, e o **Verificar PSARC** assinala um PSARC antigo com esta falha. Para um projeto já criado, basta reconstruir.
- **A música acabava 1 segundo depois da última nota:** no jogo, a música parava 1 segundo depois da última nota da pista, mesmo que a gravação continuasse (um final só com outras guitarras, um fade, um solo de bateria). Agora vai até ao fim da gravação, ou até ao **Fim da música** que escolheres. Para um projeto já criado, basta reconstruir.
- **"Usar" um tom detetado depois de outro podia impedir a reconstrução:** cada "usar" punha todos os tons do projeto na lista de tons trocáveis, e com cinco ou mais o "Aplicar e reconstruir" era recusado ("Rocksmith supports at most 4 switchable tones"). Agora o tom escolhido toma o lugar do que substitui.
- **O baixo ficava com os tons de guitarra:** um arranjo de baixo sem tons próprios usava os tons do projeto — os detetados, que são de guitarra —, ou seja, um amplificador de guitarra no baixo. Agora o baixo só usa os tons de baixo do projeto, ou o tom de baixo standard, e a página dos Tons diz-te que os tons detetados não vão para o baixo. Os tons que escolheres para a pista de baixo continuam a ser dela.

## [0.12.0 beta 1] — 2026-11-01

### Novidades

- **Tocar com a guitarra (experimental):** na Partitura, **Tocar** abre um painel para ligar a guitarra — o Real Tone Cable do Rocksmith ou uma placa de som — e tocar a pista com a música, como no Rocksmith: cada nota solta fica marcada na partitura quando passa (verde certa e a tempo, amarelo certa mas cedo ou tarde com os milissegundos, vermelho a nota errada com a que se ouviu, tracejado falhada), e o painel conta as certas, as seguidas e se tocas em média cedo ou tarde. **Calibrar o atraso** mede, com 8 cliques, o atraso entre as colunas e a entrada da guitarra. Mostra também a nota que chega (serve de afinador) e pode mandar o som da guitarra para as colunas. Os **acordes** também contam: uma moldura à volta do acorde diz se foi a tempo ou errado, e marca a corda que estava noutro traste (com o traste que se ouviu) ou que não se ouviu. Conta o que está desenhado, também com a música mais lenta. Tudo corre no browser; nada sai do computador.
- **Metrónomo na Partitura:** no painel **Áudio ▾**, ao lado dos volumes da música e das notas, **Clique em cada tempo** liga um clique em cada tempo da partitura, como está desenhada — com as correções ainda por aplicar — e o 1.º tempo de cada compasso mais agudo; **Metrónomo** acerta o volume do clique. Ouve-se logo se a grelha de compassos bate com a música. A escolha e o volume ficam guardados neste browser.
- **Faixa do metrónomo nas Barras de áudio:** com o metrónomo ligado, as **Barras de áudio** ganham, entre os ataques da gravação e as notas, uma faixa com um traço por tempo — verde quando um ataque da faixa de cima (a bateria separada, por exemplo) cai nesse tempo, laranja quando o ataque mais perto está fora, cinzento sem ataque perto. A faixa diz quantos tempos batem com um ataque e se a grelha está adiantada ou atrasada em relação ao som (a mediana, em ms), e a linha de alinhamento, com o rato por cima, diz também a distância do tempo mais perto ao seu ataque.
- **Notas da pista 3D como no Rocksmith:** as notas são transparentes, só com o contorno da cor da corda (e o número do traste), e chegam inclinadas 30° (os acordes, com a sua moldura, e as cordas soltas vêm sempre na horizontal): nos últimos 3 segundos rodam devagar, no sentido dos ponteiros do relógio, até ficarem na horizontal no instante em que tocam a corda.
- **Slides na pista 3D com curva:** o rasto de um slide sai da nota e chega à nota seguinte com uma
  curva pequena, em vez de uma esquina.
- **Palm mute na pista 3D:** em vez do laço por cima da nota, uma cruz translúcida da cor da corda,
  de canto a canto dentro da nota (também quando a nota fica na corda e na barra de uma corda solta).
- **Baixo em A220:** em **Editar info**, ao lado da afinação do baixo, **Referência de afinação do baixo** escolhe **A220 (afinação grave)**, **A440 (padrão)** ou **Automático**. Em A220 o baixo fica escrito uma oitava acima, com a referência a 220 Hz — o mesmo som, que o jogo deteta melhor numa afinação grave — e o afinador do jogo pede A220. Até aqui só acontecia sozinho abaixo de −4 meios-tons (o que continua a fazer em **Automático**); agora serve também, por exemplo, para Drop C ou D Standard. Em **A440** uma afinação abaixo de −4 fica como está, com um aviso de que o jogo pode não detetar as notas mais graves.

### Correções

- **Painel Áudio cortado num ecrã estreito:** numa janela estreita (760 px), o painel **Áudio ▾** da Partitura abria a sair pela esquerda e os controlos do lado esquerdo ficavam fora de alcance. Agora os menus ficam sempre dentro da coluna e da janela.

## [0.11.1 beta 5] — 2026-10-22

### Correções

- **Acordes com atraso a tocar na Partitura:** o som de cada nota era feito no momento em que tocava, no próprio fio da página, e num acorde sustentado isso parava a pauta dezenas de milissegundos — o acorde saía atrasado e o cursor dava um salto. Agora as notas dos segundos seguintes são preparadas antes, em segundo plano, e cada uma é agendada para o instante exato da gravação — antes saía quando o ecrã reparava que a nota tinha passado, em média 19 ms depois. E um acorde de seis cordas só soava as três primeiras: agora soam todas.
- **Letra cada vez mais desfasada (tabs do Songsterr e ficheiros GP):** uma nota ligada (prolongada) da linha da voz recebia uma sílaba, e cada ligadura empurrava todas as palavras seguintes uma nota. Numa letra escrita como uma só linha, sem pontos onde recomeçar, as palavras acabavam dezenas de segundos fora do sítio, e a "Voz (sintetizada)" com elas. Agora uma nota ligada não recebe sílaba, como no Songsterr. Num projeto já criado: página Letra → **Voltar à letra da pauta** e depois **Aplicar e reconstruir**.
- **Início da música (Partitura → Sincronização):** o valor pode ser escrito diretamente. Antes, cada tecla aplicava o número e o campo reescrevia-se logo, por isso era quase impossível escrever um valor. Agora escreves o segundo (com vírgula ou ponto, ou em minutos, 1:02.5) e carregas Enter. ↑/↓ acertam 0,01 s (Shift 0,1 s, Alt 0,001 s) e Esc desiste. Os botões **−**/**+** ao lado dão o ajuste fino: 1 ms por clique (Shift 10 ms, Alt 100 ms), e repetem enquanto estiverem carregados.
- **Letra das tabs do Songsterr presa às notas da guitarra:** o Songsterr mostra a letra por cima de todas as pistas, por isso o texto pode vir na pista da guitarra. Quando vinha, as sílabas seguiam as notas da guitarra em vez das da voz e ficavam à espera sempre que a guitarra parava, o que atrasava a letra. Agora seguem a pista de voz sempre que a tab tem uma, e o aviso da importação diz quando isto acontece. Um projeto já criado guarda o ficheiro antigo: importa a tab outra vez, num projeto novo.

## [0.11.1 beta 4] — 2026-10-21

### Novidades

- **Duas pistas** (Partitura, por baixo da pauta): mostra outra pista por baixo da partitura, no mesmo eixo do tempo. Seleciona notas numa delas — uma a uma ou com uma caixa — e passa-as (ou copia-as) para a outra, exatamente onde estavam, mesmo que as duas pistas tenham correções de sincronização diferentes. Com afinações diferentes, o traste muda para o som ficar o mesmo. Fica pendente até "Aplicar e reconstruir" e Ctrl+Z desfaz.
- **Acertar pelos ataques** (Partitura → Sincronização → Início da música): compara as notas com os ataques da gravação e move a pista inteira pela diferença — para uma pista toda adiantada ou atrasada a mesma quantidade, como acontece com os tempos de alguns vídeos do Songsterr. Recusa adivinhar quando o ritmo é tão regular que há dois encaixes possíveis, e avisa quando a diferença cresce ao longo da música (aí é o andamento). Fica pendente até "Aplicar e reconstruir".
- **Capa de qualquer sítio:** no passo 4 do assistente e na página Capa, **Ou de outro sítio** abre uma pesquisa no Google Imagens com a banda e o álbum (ou o título) e aceita o link da imagem que lá encontrares, de qualquer site público, ou a própria imagem colada com Ctrl+V. WebP, GIF e outros formatos são convertidos para PNG. Só são descarregadas imagens de sites públicos: um link para dentro da tua rede ou do teu computador é recusado.

### Correções

- **Letra das tabs do Songsterr atrasada:** uma nota de ornamento (grace) na linha vocal não recebia sílaba, e cada sílaba a seguir caía uma nota mais tarde, cada vez mais atrasada ao longo da música. Agora uma nota de ornamento recebe a sua sílaba, como no Songsterr e no Guitar Pro (também em ficheiros GP7/GP8). As notas de ornamento das tabs do Songsterr passam a vir no ficheiro, em vez de serem descartadas. Um projeto já criado guarda o ficheiro antigo: importa a tab outra vez, num projeto novo.

## [0.11.1 beta 3] — 2026-10-21

### Correções

- **Partitura, braço e pista 3D a tocar adiantados:** durante a reprodução, o cursor e as notas acesas iam à frente do que se ouve, pelo atraso da saída de som do computador (dezenas de milissegundos com colunas ou auscultadores com fio, algumas centenas com Bluetooth). Uma pista certa parecia ter as notas adiantadas, e acertá-la a olho deixava-a atrasada no jogo. Agora o que se vê acompanha o que se ouve; a pausa para onde se estava a ouvir.
- **Braço da guitarra:** clicar numa nota da partitura acende só essa nota no braço. Antes, a nota anterior também ficava acesa quando as duas estavam a menos de 0,16 s uma da outra (uma nota curta ficava acesa esse tempo mínimo, mesmo depois de a seguinte começar).
- **Tabs do Songsterr — passo 3:** depois de importar uma tab do Songsterr, escolher outro ficheiro no passo 1 (um GP teu ou um PDF) já não leva consigo os tempos dessa tab, do vídeo nem o áudio dele. Se ir buscar os vídeos ao Songsterr falhar, o assistente diz que falhou (em vez de dizer que não há vídeos) e deixa tentar de novo em «Procurar vídeos». Uma transferência do áudio do vídeo que acabe depois de escolheres o andamento da tab já não passa a ser a gravação. Uma mudança de andamento numa posição do compasso que o RockForge não sabe ler passa a ser avisada.

## [0.11.1 beta 2] — 2026-10-21

### Novidades

- **Partitura:** sem nenhum modo escolhido, clicar numa nota leva o cursor a essa nota, e o braço mostra-a e escolhe-a ("Todas as notas").
- **Sincronização:** o início da música, as correções, as secções, as mudanças de tom, a letra e o silêncio inicial passam a ajustar-se ao milissegundo (três casas decimais).
- **Pista 3D — bends:** um bend passa a ver-se em verde-água. O rasto da nota sobe seguindo o bend (subir, segurar, soltar, pré-bend) e, quando a nota chega às cordas, sobe na corda à medida que é dobrada, até uma moldura tracejada na altura que o bend tem de alcançar — um tom sobe um espaço de corda.
- **Marcar a ouvir — cada ataque:** um novo modo, "Toco em cada ataque", marca com a tecla B cada palhetada que ouves, sem mexer na partitura. Os toques ficam a verde por cima da pauta e guardados com o projeto, por pista; a partitura mostra as notas sem toque e os toques sem nota, com "Diferença anterior/seguinte". Para corrigir, "Ataques marcados" em "Encaixar em" leva as notas que arrastas ou acrescentas para os toques, e "Encaixar as notas selecionadas nos toques" leva cada nota ou acorde ao toque mais perto. Pedido de Liam.

### Correções

- **Tabs do Songsterr — sincronização:** uma tab importada do Songsterr perdia as casas decimais do andamento (117,85 BPM ficava 117) e as mudanças de andamento a meio do compasso, por isso começava certa e ia-se afastando da gravação. Agora as notas seguem o andamento da própria tab, compasso a compasso, como no leitor do Songsterr. No passo 3 escolhes com que gravação vais tocar — o MP3 do Songsterr (ou outra que siga a tab) ou o áudio de um vídeo do YouTube — e cada opção diz com que gravação bate; se carregares um ficheiro teu com os tempos de um vídeo, aparece um aviso.
- **Pasta de trabalho mudada de sítio:** depois de mover a pasta de dados do RockForge (para outro disco ou outro computador), os projetos antigos deixavam de encontrar o bundle, a gravação, o ficheiro GP e os stems. No arranque, o RockForge passa a procurá-los na pasta nova.
- **Songsterr:** um vídeo cujas marcações começam antes do início do vídeo (uma contagem marcada em tempos negativos) era recusado ao criar o projeto. Agora é aceite, e cada compasso fica na sua marcação. Contribuição de mongrelx (#5).
- **Arranjo sem notas:** quando a pista GP escolhida para um arranjo não tem notas (uma pista de voz, de bateria ou vazia), o erro diz agora qual arranjo e qual pista, e o que fazer, em vez de só "arrangement has no notes".
- **Braço — "Só as iguais à escolhida":** sem nenhuma nota escolhida, mostrava todas as notas do braço. Agora só aparecem as equivalentes à nota escolhida (no braço ou clicada na partitura), e nada até escolheres uma.

## [0.11.1 beta 1] — 2026-10-20

### Novidades

- **Braço — Todas as notas:** um novo interruptor ao lado de "Braço" mostra o nome de todas as notas da afinação da pista. Clica numa nota para ver onde mais está o mesmo som e a mesma nota noutra oitava. Podes mostrar o nome com ou sem a oitava, e só as notas iguais à escolhida ou só as naturais.
- **Tons:** já podes mudar o tempo em que um tom entra. Arrasta a marca laranja da mudança na partitura, escreve os segundos na lista "Tons de cada pista", ou põe o cursor no sítio e carrega em "= cursor".

### Correções

- **Lote (álbum):** os projetos criados em lote voltam a trazer os palm mutes e as notas abafadas da partitura. Com as versões mais recentes de uma das bibliotecas da app, perdiam-se sem aviso.
- **Secções:** as secções que editaste passam a acompanhar uma correção de sincronização feita antes da mesma reconstrução, como as mudanças de tom. Antes, as notas mudavam de sítio e a secção ficava no tempo antigo. "+ Adicionar no cursor" põe a secção exatamente onde o cursor está, mesmo com uma correção pendente.
- **Tons:** uma mudança de tom passa a acompanhar uma correção de sincronização feita antes da mesma reconstrução. Antes, as notas mudavam de sítio e a troca ficava no tempo antigo.
- **Rocksmith:** duas músicas cujos nomes começam pelas mesmas 30 letras (por exemplo, duas versões ao vivo) já não se substituem uma à outra no jogo, e o mesmo para títulos sem letras latinas (cirílico, japonês…). Atenção: estas músicas mudam de identificador ao serem reconstruídas e o jogo começa o progresso delas do zero. As músicas de nome curto não mudam.

## [0.11.0 beta 4] — 2026-10-18

### Correções

- **Projetos e ficheiros:**
  - Uma pista chamada "Lead/Rhythm" já não vai para os dois arranjos (a construção falhava).
  - Um ficheiro .gp bloqueado no Guitar Pro é recusado com uma mensagem, em vez de um erro interno.
  - Um projeto novo recusado já não deixa a gravação esquecida no disco.
  - Não se apaga um projeto enquanto corre uma deteção ou separação nele.
- **Partitura importada:**
  - Um slide de entrada no traste 1 já não transforma uma nota anterior num slide de segundos.
  - Os trilos guardam a dedilhação e o slide final.
  - O capo já não leva alvos de slide para lá do traste 24.
  - Uma linha de letra GP7 num compasso que nunca toca já não aparece no início.
- **Exportar para Guitar Pro:**
  - Notas muito rápidas na mesma corda já não estragam o ficheiro.
  - O arredondamento do BPM já não acumula desvio, e o andamento de compassos sem notas já não se perde.
  - Uma correção de andamento ganha a um andamento deixado noutra pista.
- **Letras:**
  - As sílabas UltraStar da mesma palavra ficam ligadas.
  - Uma linha LRC com vários tempos é cantada em cada um.
- **DLC Builder:** o bend de meio tom e o acorde todo abafado passam a ser escritos no XML.
- **Versões:** ao apagar a versão anterior, os instrumentos separados só passam para uma versão que usa a mesma gravação, e as versões irmãs continuam a encontrá-los.
- **Transferências:** duas transferências do pacote ao mesmo tempo já não o estragam.
- **Tons:** um tom com valores inválidos é recusado logo, em vez de fazer falhar a construção.
- **Windows:** etiquetas ou caminhos em japonês ou cirílico já não fazem falhar a construção.
- **.exe:**
  - Sem WebView2, volta a desligar-se quando se fecha o separador do browser.
  - A instalação dos componentes já não fica parada para sempre num download que encrava.
- **Editor:**
  - A seleção de notas e o ↑/↓ já não passam para a outra pista.
  - Abrir outro projeto depressa já não mostra a partitura ou a gravação do anterior.
  - A pista 3D fechada enquanto carrega já não arranca.

## [0.11.0 beta 3] — 2026-10-18

### Novidades

- **Juntar duas pistas: escolhe os compassos** (Novo projeto → Pistas, e Editar info). Uma grelha
  com os compassos da música diz quais entram no arranjo; por defeito, só os compassos em que o
  arranjo não tem notas — assim um LEAD com poucas notas recebe as partes do RHYTHM só onde está
  calado. Clica, arrasta ou Shift+clique para escolher. Experimental.

### Correções

- **Mover notas e acordes sem estragar o andamento.** Para mudar notas de sítio usava-se o modo
  "Arrastar", que é uma ferramenta de sincronização: cada arrasto estica o tempo à volta, muda o
  BPM dos compassos e não deixa uma nota passar a outra. Agora, em **Editar notas**, arrastar uma
  caixa no espaço vazio (ou Ctrl+clique) seleciona um acorde ou várias notas, e arrastar uma delas
  move-as todas — podem passar por outras notas e o andamento não muda. O "Arrastar" diz o que
  faz e avisa quando uma nota tenta passar a vizinha.
- **O que mudavas durante uma deteção já não se perde.** Enquanto corria "Detetar letra",
  "Detetar tom" ou "Separar instrumentos", uma capa carregada, "Marcar como sincronizada", a pista
  principal, os tons trocados ou "Instalar no jogo" eram desfeitos pela linha de progresso seguinte.
- **No .exe, a deteção de letra funciona.** Falhava sempre, ao fim de minutos de separação.
- **Um título ou artista com acento ("Canção", "Beyoncé") já tem .psarc** quando o Wwise está
  instalado. O nome interno da música passa a ser só letras sem acento (as músicas com acento
  ganham um novo nome interno; reinstala-as no jogo).
- **Editar uma nota já não lhe tira o slide**, nem a curva do bend, a ligação à nota seguinte ou a
  dedilhação. Colar notas também mantém o slide.
- **As ferramentas de sincronização já não dobram a partitura** quando usadas depois de acertar o
  "Início": "Arrastar", "Marcar", "Mover seguintes", "Corrigir daqui" e "Marcar a ouvir" fixam o
  início e o fim da música. Antes, as notas a seguir perdiam o acerto e a reconstrução podia falhar
  com "beats must be in chronological order"; agora, se uma correção dobrar o tempo, a mensagem diz
  em que ponto.
- **O encaixe "Cursor" funciona** (levava as notas para o último tempo da música).
- **"Guitar Pro com as notas editadas" mantém o capo.**
- **"Verificar PSARC" já não acusa falha** numa música com slap, pop ou tap.
- **Uma capa recusada (grande demais ou que não é imagem) já não apaga a capa que havia.**
- **Um projeto (.rfproj) ou ficheiro de sincronização com um valor errado é recusado** a dizer qual,
  em vez de deitar abaixo a página inicial.
- **Ficheiros GP7/8 com um piano (duas pautas) antes da guitarra** já leem a pista certa.

## [0.11.0 beta 2] — 2026-10-18

### Novidades

- **Juntar duas pistas num só arranjo** (Novo projeto → Pistas, e Editar info): para uma parte que
  o ficheiro dividiu em duas pistas — o Songsterr faz isto muitas vezes com um só guitarrista — as
  notas da segunda pista entram no arranjo escolhido. Têm de ter a mesma afinação e o mesmo capo;
  onde as duas tocam a mesma corda ao mesmo tempo, fica a nota do arranjo.
- **Barras de áudio: uma linha para ver se estão alinhadas.** Com o rato por cima das barras ou
  da partitura, uma linha desce pelas duas faixas e as barras dizem quanto a nota mais próxima está
  antes ou depois do ataque ("Nota 20 ms antes do ataque", verde quando bate). **Ctrl + roda do
  rato** faz zoom onde está o rato.

## [0.11.0 beta 1] — 2026-10-18

### Novidades

- **Contar as instalações, só se disseres que sim**: a página inicial pergunta uma vez se a
  instalação pode contar, para se saber quantas pessoas usam o RockForge (o GitHub só mostra
  downloads). Envia, uma vez por versão, um número ao acaso, a versão, o tipo de instalação e o
  sistema — nada sobre ti nem sobre as tuas músicas, e o endereço IP não é guardado. Desliga-se
  em Definições → Geral → **Contar esta instalação**, e o que foi enviado é apagado.
- **Exportar e importar o projeto** (Exportar → **Projeto RockForge (.rfproj)**; página inicial →
  **Importar projeto**): o projeto inteiro num ficheiro — a gravação, o ficheiro Guitar Pro, a
  capa, todas as correções e, se quiseres, os instrumentos separados — para o abrir noutro
  computador, guardar uma cópia ou enviá-lo a alguém. Ao importar fica um projeto novo, que é
  construído outra vez.
- **Barras de áudio por cima da partitura** (Partitura → **Barras de áudio**): uma faixa com a
  gravação e outra com o som das notas da pista, no mesmo eixo do tempo. Onde os picos das duas
  não caem juntos, a partitura está fora de tempo. As barras da gravação mostram os **ataques**
  — cada batida um pico estreito, mesmo numa guitarra distorcida — ou o **volume**, do que está
  a tocar, da mistura completa ou de um instrumento separado (a guitarra, o baixo… e, para os
  ataques, a bateria); as das notas seguem as correções ainda por aplicar. Ligadas sem nada
  separado, perguntam primeiro se queres separar os instrumentos (no fim passam para o da pista);
  **Cancelar** mostra o volume da mistura sem separar nem analisar nada.
- **Pista 3D: a zona da mão acende quando uma nota bate nas cordas**, como no Rocksmith — um
  retângulo com brilho à volta dos trastes onde está a mão (2–5, por exemplo), que fica aceso
  enquanto a nota soa.

## [0.10.0 beta 17] — 2026-10-18

### Novidades

- **Os tons importados de um texto aparecem num gráfico**, como o das sugestões por secção: em
  cada pista, uma faixa com o tom que soa em cada momento, as secções por baixo e, depois de
  **Detetar tom**, a distorção da gravação por cima, para comparares. Aparece ao ler a resposta e
  fica em **Tons de cada pista** depois de aplicar (também com os tons que marcas à mão); clicar
  numa parte leva o cursor para lá.

## [0.10.0 beta 16] — 2026-10-17

### Novo
- **Novidades depois de cada atualização:** ao abrir uma versão nova, a página inicial lista tudo
  o que mudou desde a versão que usaste da última vez — as mesmas entradas destas notas — até
  carregares em "Percebido". Em Definições → Geral → Sobre o RockForge, "Novidades desta versão"
  mostra-as de novo.
- **Selecionar do cursor até ao fim** (Notas ▾, ou Shift+End): todas as notas da pista daí até ao
  fim ficam selecionadas, e no modo "Arrastar" arrastar uma move-as todas. A pedido de um
  utilizador, para acertar a música do princípio para o fim.
- **Um só andamento** (Sincronização → Andamento): quando a partitura muda de andamento a meio e
  a gravação não, põe todos os compassos da pista no mesmo BPM, com o início no sítio.
- **Guia: sincronizar passo a passo**, numa tab que nunca foi sincronizada (andamento, primeiro
  compasso, e acertar ao longo da música).

### Corrigido
- **Arrastar uma seleção esticava as notas antes dela:** com outra correção pendente (por exemplo
  o "Início"), as notas entre essa correção e a seleção eram arrastadas aos poucos com ela, e as
  que vinham a seguir à seleção perdiam a correção. Agora só a seleção se move.

## [0.10.0 beta 15] — 2026-10-17

### Novo
- **Importar tons de um texto** (página Tons): "Copiar o pedido" prepara um pedido para o
  ChatGPT (ou outro assistente) com a música, as pistas, as secções com compassos e tempos e o
  equipamento do jogo; colas a resposta e "Ler a resposta" mostra os tons — amplificador, coluna,
  pedais, racks e as regulações — e onde entra cada um em cada pista, dito por compasso, secção ou
  tempo. Cada adaptação fica à vista (um equipamento lido como o mais parecido, um controlo fora
  dos limites, um tom a mais numa pista); "Aplicar" muda os tons como uma edição tua, com
  desfazer, e grava-se com "Aplicar e reconstruir".

## [0.10.0 beta 14] — 2026-10-17

### Novo
- **Estrela no GitHub:** um botão "Dar uma estrela" ao lado de "Paga-me um café" (e em
  Definições → Geral → Apoiar o projeto) abre o RockForge no GitHub. Depois do primeiro projeto
  construído, a página inicial pergunta uma vez, com discrição, se podes dar uma estrela — com
  "Agora não" (mais uma vez daqui a 30 dias) e "Não perguntar mais". Nada é enviado.

## [0.10.0 beta 13] — 2026-10-17

### Novo
- **Legenda da partitura:** o interruptor "Legenda" (ao lado de "Braço" e "Pista 3D") mostra o que
  quer dizer cada marca da partitura, desenhada como aparece — notas, anéis, caudas, compassos,
  secções, tons, correções, posição da mão, separadores das pistas e os ataques da gravação (as
  bolas e os traços laranja). O cartão "Ataques da gravação" mostra os seus quatro.
- **Sobre o RockForge** (Definições → Geral): a versão e que build dela está a correr (o commit,
  quando foi construída, como foi instalada), e **"Copiar informação para relatório"**, que põe na
  área de transferência o build, o sistema, o software externo encontrado e o fim do registo
  técnico, para um relatório de erro — sem palavras-passe, tokens nem o teu nome de utilizador.
- **Registo técnico** em `logs/` dentro da pasta de trabalho (`rockforge.log`, e
  `rockforge-worker.log` para um worker separado): cada linha com a hora, o nível e a parte da
  aplicação, em rotação para nunca passar de ~12 MB. Um erro inesperado passa a dar um id que podes
  citar, e o mesmo id está no registo. O nível é o `ROCKFORGE_LOG_LEVEL`.

### Alterado
- **Os números de versão seguem o Semantic Versioning**, `0.10.0-beta.13` e assim por diante, com
  as fases dev, beta, release candidate e estável e regras fixas para o que vem a seguir
  (`docs/VERSIONING.md`). Cada bug encontrado, cada correção e cada versão ficam registados com um
  identificador permanente em `tracking/` (`BUG_LOG.md`, `FIX_LOG.md`, `RELEASE_LOG.md`), com todo o
  histórico, e uma versão só é publicada se cumprir os critérios de lançamento
  (`docs/RELEASE_PROCESS.md`).
- A saída da consola do `.exe` passou para `logs/console.log`, com as três execuções anteriores
  guardadas; o `start.bat` guarda o `logs\worker.log` anterior como `worker.prev.log`.

### Corrigido
- **Pista 3D apanhava a roda do rato:** ao deslocar a página com o rato por cima da pista 3D, a
  roda passava a fazer zoom na pista. Agora a roda só mexe na câmara depois de clicares na pista;
  Esc ou um clique fora largam-na.
- **"Não tenho o Wwise" com o Wwise instalado:** a variável `WWISEROOT` que o Audiokinetic Launcher
  deixa no Windows aponta muitas vezes para outra versão (o 2024/2025), e o RockForge tomava-a como
  definitiva, sem procurar o 2023.1 instalado ao lado. Agora só a pasta escolhida por ti em
  Definições é definitiva. Uma conversão do Wwise que falha também já não diz "Wwise não
  encontrado": mostra o erro do próprio Wwise. E um .psarc sem som já não aparece como "PSARC
  jogável" em "Antes de usar".

## [0.10.0 beta 12] — 2026-10-17

### Novo
- **Editar notas — arrastar e mudar o traste com as setas:** no modo "Editar notas", arrasta uma
  nota para outro tempo ou outra corda; ↑/↓ sobem ou descem um traste à última nota clicada (com
  Ctrl, uma oitava), e ela soa. Com Shift, arrastar duplica a nota ou o acorde e leva a cópia. O fim da cauda de uma nota
  arrasta-se para mudar a duração (sustain).

### Corrigido
- **Uma nota apagada continuava a soar até reconstruir:** o clique das notas, a fonte "sintetizada"
  e o braço tocavam a partitura como foi construída. Agora tocam o que está no ecrã, com as
  edições por aplicar.
- **Inserir uma nota num solo criava um acorde:** a nota nova encaixava no tempo inteiro mais
  perto, que num solo rápido é o da nota anterior. Agora encaixa no máximo em semicolcheias (com
  Alt, livre).
- **"Início da música" depois da sincronização automática:** mudar o início só ajustava o
  primeiro troço da música. Agora desloca a pista inteira, com as correções que já lá estavam.

## [0.10.0 beta 11] — 2026-10-17

### Corrigido
- **Acordes "pintados" de cima a baixo no jogo:** um acorde com cordas soltas e sem sustain (um
  power chord 0-0-0 numa afinação drop, por exemplo) ia sem as notas de acorde que o jogo usa para
  o desenhar, e aparecia como um bloco de cor sólido. Agora vai como o DLC Builder o escreve.
  A verificação do PSARC (Exportar → "Antes de usar") aponta o problema num PSARC antigo — basta reconstruir.

## [0.10.0 beta 10] — 2026-10-16

### Novo
- **Pista 3D com câmara livre:** arrasta para rodar a vista até 120° para cada lado e de rente à
  pista (0°) até vista de cima (90°); a roda do rato aproxima ou afasta e um duplo clique repõe.
  Os mesmos eixos estão em "Câmara", e a vista fica guardada.
- **Ataques da gravação — escolher o instrumento:** "Medir em" escolhe um instrumento separado
  (por omissão a guitarra, e o baixo na pista Bass) ou a mistura. Sem instrumentos separados,
  pede confirmação antes de medir na mistura. Num instrumento separado, os restos baixinhos dos
  outros (que a separação deixa) já não aparecem como ataques falsos.

### Corrigido
- **Ataques da gravação com "Silêncio inicial":** num projeto com silêncio inicial, os ataques
  apareciam atrasados nesse tempo, e notas sincronizadas ficavam entre os traços. A
  sincronização automática tinha o mesmo desvio.
- **Recarregar ficheiro GP com o áudio do ficheiro:** a guitarra separada e a deteção de tons da
  gravação antiga já não passam para a nova versão (descreviam outra gravação).

## [0.10.0 beta 9] — 2026-10-16

### Novo
- **Ataques da gravação** (inspetor Sincronização): marca por cima da pauta onde a gravação tem
  ataques e realça as diferenças com a tab — notas sem ataque perto e ataques fortes sem nota —,
  com «Diferença anterior/seguinte» para lá chegar. Para tabs com o ritmo errado. Mede no stem
  de guitarra quando os instrumentos já foram separados, senão na mistura. Diz quando se toca,
  não que notas; não muda nada na partitura.

### Corrigido
- **As notas longas soam o tempo todo na pré-escuta**: o som das notas no editor (o toque de cada
  nota e a fonte «sintetizada») tocava todas as notas como uma palhetada curta, mesmo as
  sustentadas. Agora cada nota dura a sustentação que se vê na pauta; as curtas soam como antes.

## [0.10.0 beta 8] — 2026-10-16

### Alterado
- **O aviso «Há uma versão nova» chega mais depressa**: a app pergunta ao GitHub no máximo uma vez
  por hora (era uma vez por dia), e uma página que fica aberta volta a perguntar de hora a hora.

### Corrigido
- **Uma capa do teu computador logo ao criar o projeto**: o passo 4 do «Novo projeto» só deixava
  escolher um resultado da pesquisa online ou «Sem capa». Agora também aceita uma imagem JPEG ou
  PNG do computador, que vai na primeira construção (antes, só na página Capa, depois de criar).
- **No `.exe`, a GPU nunca era usada**: a app perguntava ao próprio `.exe` se havia uma GPU, e
  o `.exe` não traz o PyTorch (está no Python dos componentes extra) — por isso a separação de
  stems e a deteção de tons e de letra corriam sempre no CPU, mesmo com uma NVIDIA. Agora a
  pergunta é feita ao Python dos componentes.

## [0.10.0 beta 7] — 2026-10-15

### Novo
- **Sincronizar automaticamente, com andamento variável — experimental** (inspetor
  Sincronização): analisa a gravação e leva cada compasso para onde as suas notas soam, deixando o
  andamento mudar ao longo da música. Mantém os tempos da partitura (não lê a música ao dobro ou à
  metade), fica como correções pendentes que se desfazem com um Ctrl+Z, e lista os compassos a
  verificar de ouvido (os que vêm depois de uma pausa e os que não bateram certo). Pode errar:
  testado em gravações sintéticas, ainda não em músicas reais.
- **Ícone próprio**: uma palheta de guitarra laranja com uma bigorna e uma faísca. Aparece no
  `.exe`, na barra de tarefas, nos atalhos, no instalador e no separador do browser.

### Corrigido
- **Nenhum modo vem selecionado ao entrar num projeto.** O «Corrigir daqui» estava ligado por
  omissão, e o primeiro clique numa nota re-temporizava a música; agora um clique só seleciona ou
  move o cursor até escolheres um modo.
- **O ecrã preto que piscava ao clicar em alguns botões no `.exe`**: era a janela de consola de
  cada programa que a app corre por trás (ffmpeg, o Python dos componentes extra, yt-dlp…). Passam
  todos a correr sem janela.
- **O Wwise instalado mas «não detetado»**: o RockForge procura agora também em qualquer disco
  (até duas pastas abaixo da raiz, como `I:\Rocksmith\Wwise_…`) e no `WWISEROOT` que o
  instalador do Wwise grava no registo, e quando há um Wwise que não serve diz qual é e porquê —
  o Audiokinetic Launcher instala por omissão a versão mais recente (2024/2025), e só o 2019–2023
  converte o áudio (como no DLC Builder). Antes dizia só «ROCKFORGE_WWISE_ROOT não está
  definido».
- **Notas curtas sem rasto de sustentação**: cada colcheia e semicolcheia saía com a duração
  escrita no Guitar Pro como sustentação, por isso o jogo desenhava um rasto atrás de todas as
  notas de um riff. Agora, como nos charts feitos à mão, só uma nota de um tempo ou mais tem
  sustentação, a não ser que o rasto faça falta (slide, nota ligada, bend, vibrato, let ring,
  tremolo, trilo).
- **As casas (1.ª/2.ª vez) no regresso de um D.C./D.S.**: as repetições já não se repetiam nesse
  regresso, mas a 1.ª casa tocava outra vez antes da 2.ª. Agora segue a convenção habitual — sem
  repetições e só a última casa — e, como um ficheiro Guitar Pro não diz qual se pretende, o
  aviso do projeto diz que foi essa a assumida.

## [0.10.0 beta 6] — 2026-10-15

### Novo
- **«Marcar a ouvir», para tabs sem sincronização** (inspetor Sincronização): dás play e carregas
  em **B** no primeiro tempo de cada compasso (ou em cada tempo), e as notas encaixam nos teus
  toques enquanto tocas. Backspace tira o último toque, Esc termina; podes abrandar a
  reprodução, e os toques são suavizados para tirar o tremor da mão. Ficam como correções
  pendentes (um Ctrl+Z desfá-los todos) até «Aplicar e reconstruir».

### Corrigido
- **No `.exe`, os componentes extra instalados não eram usados** quando a definição «Python para
  o ML» ficava vazia: o cartão dizia que estava tudo instalado e o resto da aplicação que
  faltava. Agora o RockForge encontra sozinho o Python dos componentes; um caminho escolhido à
  mão continua a ganhar.

## [0.10.0 beta 5] — 2026-10-15

Inclui o que estava preparado para a beta 4, que não chegou a ser publicada.

### Novo
- **Editor de posições da mão (FHP).** Uma faixa por baixo da pauta mostra onde o jogo põe a mão,
  e o novo modo «Posição da mão (FHP)» (tecla 0) deixa pôr, mudar (traste e largura) e apagar
  posições, pista a pista; uma nota fora da sua posição fica com um anel vermelho. As tuas
  posições vão para o `.psarc` (em todos os níveis de dificuldade) e para o projeto do DLC
  Builder; Notas ▾ → «Repor automáticas» volta às calculadas. A pista 3D segue-as.
- **Arranjo de baixo (Bass).** Escolhe a pista de baixo do ficheiro Guitar Pro no assistente
  (ou em «Editar info») e o projeto ganha um arranjo BASS, codificado como o DLC Builder o faz.
  Um baixo de 5 cordas é dobrado nas quatro cordas que perdem menos notas, com um aviso; uma
  afinação muito grave (B standard) é escrita uma oitava acima a 220 Hz, como no DLC Builder,
  para o jogo detetar as notas. A partitura, o braço e a pista 3D mostram quatro cordas. Ainda
  não foi tocado no jogo — diz-nos como corre.
- **Aviso de versão nova** na página inicial: o RockForge pergunta às Releases do GitHub, no
  máximo uma vez por dia, se há uma versão mais recente (desliga-se em Definições → Geral). Quem
  usa o `start.bat` com o git não o vê, porque se atualiza sozinho.
- **O `.exe` instala sozinho os componentes extra**: análise de áudio, deteção de tom e de letra,
  conversão de PDF e áudio do YouTube. O instalador oferece-os (marcados) e a página inicial
  também; o RockForge descarrega um Python 3.11 só seu com os pacotes (o PyTorch com CUDA quando
  há uma GPU NVIDIA) e o Deno, para os dados locais da conta, e o desinstalador apaga-os. A
  importação de PDF passa a funcionar no `.exe`.
- **O Wwise é encontrado sozinho** onde o Audiokinetic Launcher o instala, ou indica-se em
  Definições → Geral → «Pasta do Wwise». A página inicial e a última página do instalador avisam
  quando falta (a licença não permite incluí-lo).

### Alterado
- **As posições da mão automáticas foram refeitas** com base em gráficos feitos à mão: um acorde
  põe a mão onde está o indicador, as outras notas deixam a mão onde está enquanto um dedo lá
  chega, e a mão só muda na primeira nota que já não alcança. Comparadas com dois CDLC da
  comunidade, coincidem em 98% das notas (antes 80%), com o mesmo número de mudanças.
- O XML para o DLC Builder passa a levar as mesmas posições da mão automáticas que o `.psarc`
  (antes eram calculadas de duas maneiras diferentes).

### Corrigido
- **No `.exe`, os botões «Descarregar» não faziam nada** (nem davam erro): a janela própria
  bloqueava as descargas. Agora abre a janela «Guardar como».
- **O capo do ficheiro Guitar Pro era ignorado.** Passa a ser lido (GP3-5 e GP7/8): os trastes
  passam a contar a partir da pestana, como no Rocksmith, e o arranjo leva o capo.
- **Sem Wwise, o `.psarc` levava o WAV inteiro** (uns 30 MB) num sítio que o jogo não lê. Já não
  leva: o áudio fica no bundle para o DLC Builder e a aplicação diz que falta o Wwise.
- Um nível de dificuldade só com cordas soltas ficava sem âncora no `.psarc` (apanhado pela
  verificação do PSARC num baixo cujas notas mais simples são as fundamentais soltas).

## [0.10.0 beta 3] — 2026-10-15

### Novo
- Botão **«Paga-me um café»** (PayPal) na página inicial e um cartão **Apoiar o projeto** em
  Definições → Geral. O RockForge continua gratuito.
- **Vídeo tutorial** (português e inglês) e um GIF no README.

## [0.10.0 beta 2] — 2026-10-15

### Distribuição
- **Instalador e zip portátil para Windows** nas Releases, construídos e testados
  automaticamente (o `.exe` arranca e cria um projeto antes de ser publicado), com um
  `SHA256SUMS.txt`. Não precisam de Python e trazem o ffmpeg (uma versão LGPL, com a sua licença
  e o link para o código-fonte).
- Licenças esclarecidas: o código adaptado do alphaTab está em dois ficheiros próprios, sob
  MPL-2.0; o resto é MIT.
- Corrigido no `.exe`: um projeto sem tons próprios não gerava o `.psarc` (faltavam no pacote os
  tons por defeito do DLC Builder). Encontrado pelo teste automático do `.exe`.

### Novo
- **Pista 3D com a simbologia do Rocksmith:** a nota deixa de ter o número do traste — o
  número do traste no braço passa a âmbar e brilha à medida que se aproxima uma nota desse
  traste, e fica aceso enquanto ela soa ("Traste na nota" volta a pôr o número na nota). As
  letras das técnicas dão lugar aos símbolos do jogo: ▼ hammer-on e ▲ pull-off na nota; por
  cima, laço (palm mute), anel com ponto (harmónico), olho (pinch), V largo (tapping), bloco com
  entalhe / com bico (slap / pop) e chevrons ˄ para a força do bend; moldura dupla (acento);
  rasto ondulado (vibrato) e em zigue-zague (tremolo picking).
- **Desfazer / Refazer** em tudo o que está pendente: correções de sincronização, andamento,
  notas, letra, secções, tons e opções da construção, em qualquer página do projeto (botões na
  barra de cima, Ctrl+Z, Ctrl+Shift+Z ou Ctrl+Y). Antes só se podia desfazer o último apagar
  de notas.
- **As alterações por aplicar ficam guardadas automaticamente** neste browser: fechar a
  aplicação antes de "Aplicar e reconstruir" já não as perde, e ao reabrir o projeto pergunta
  se as queres recuperar.
- **Repetir um trecho (A–B)** no transporte: marca A e B no cursor (ou [ e ]) e a reprodução
  fica nesse trecho até desligares (L); o trecho aparece na partitura. Com a velocidade, serve
  para ouvir um passo devagar até a sincronização bater.
- **Atalhos de teclado à vista:** **?** (ou o botão da tecla) mostra-os todos; **1–9** escolhem o
  modo da partitura, com o número ao lado de cada um no menu Modo ▾.
- **Notas ligadas:** um slide legato do Guitar Pro (a nota de chegada sem nova palhetada) chega ao
  jogo como em Rocksmith — a nota corre até à seguinte sem ataque novo, nos XML do DLC Builder e
  no PSARC. Na partitura, um arco por cima da nota. A exportação "Guitar Pro com as notas
  editadas" volta a escrevê-lo como slide legato.
- **Arpejos:** notas soltas em let ring sobre a forma de um acorde (pelo menos três, em três
  cordas, numa só posição da mão) passam a aparecer no jogo com a forma do acorde por cima, como
  nos arpejos das músicas originais. O Guitar Pro não marca arpejos, por isso são deduzidos; na
  partitura ficam com uma chaveta "arpejo C" por baixo.
- A verificação do PSARC ("Antes de usar", na página Exportar) confere também as ligações e os
  arpejos.
- A barra de cima do projeto já não sobrepõe o estado aos botões "Editar info"/"Versão anterior"
  em ecrãs estreitos: o estado e o "Pendente" encolhem e "Descarregar" fica só com o ícone.

### Segurança
- Um título, nome de tom, secção ou letra vindos de fora (ficheiro GP, Songsterr, LRCLIB, CDLC
  de outras pessoas) já não conseguem correr código na página: o texto passou a ser escapado
  também dentro dos atributos.
- O servidor só responde a `localhost`/`127.0.0.1`: uma página web que aponte o seu domínio
  para o teu computador (DNS rebinding) é recusada. Outros nomes juntam-se em
  `ROCKFORGE_ALLOWED_HOSTS`. Um pedido com `Origin: null` conta como vindo de outro site.
- Todas as respostas levam `X-Content-Type-Options: nosniff` e não podem ser mostradas dentro
  de outro site.
- Docker: a imagem passa a gerar o `.psarc` (faltava o `[psarc]`).

### Corrigido
- O áudio de um ficheiro GP8 em `.opus`, `.webm`, `.aac`, `.mp4` ou `.wma` (e um download do
  YouTube nesses formatos) era encontrado mas a construção recusava-o. Agora há uma só lista de
  formatos, e também se podem carregar.
- "Aplicar e reconstruir" com duplo clique criava duas versões.
- Uma resposta atrasada de um projeto que já fechaste (ou de outro que abriste a seguir) reabria-o;
  e a deteção de tom/stems continuava a consultar o projeto novo depois de mudares.
- `1:60` na duração das letras encontradas e `[00:60.00]` no LRC exportado.
- Um silêncio inicial negativo era aceite ao criar o projeto e desalinhava as correções depois de
  mudar o andamento.
- Saiu a caixa "Lead/Rhythm (exp.)", que já não fazia nada.
- **O desvio da afinação chega ao jogo.** "Detetar afinação" media quantos cents a gravação está
  afastada do Lá 440 Hz, mas o valor nunca chegava ao `.psarc` (saía sempre 0). Agora há um campo
  "Desvio da afinação (cents)" (−50 a +50) em Exportar → Opções da construção, preenchido pela
  deteção ou à mão, igual em todas as pistas. Os seis números "Afinação (MIDI)", que também não
  faziam nada, saíram: a afinação das cordas muda-se em "Editar info".

## [0.10.0 beta 1] — 2026-10-14

Primeira versão pública, em beta: pronta a usar, mas à espera de mais testes no jogo e
num PC sem Python antes da 1.0.0.

### Criar um projeto
- Ficheiros Guitar Pro 3, 4, 5 e 7/8 (`.gp`): notas, trastes, técnicas, andamentos, secções e
  letra lidos do ficheiro; repetições, voltas e saltos D.S./D.C. pela ordem em que se tocam; os
  pontos de sincronização e o áudio de um ficheiro Guitar Pro 8.
- Sem ficheiro Guitar Pro: a tab importada de um link do Songsterr (com os tempos de cada compasso
  no vídeo), ou um PDF ou imagem da tab convertidos pelo PDF-to-GP5.
- A gravação: um ficheiro de áudio, o áudio dentro do ficheiro GP8, ou o áudio de um vídeo do
  YouTube.
- Assistente de 4 passos e um modo de lote para álbuns inteiros; álbum, ano, capa e letra
  sincronizada procurados online e escolhidos por ti.

### Sincronizar e editar
- Início da música, ajuste do BPM, "Corrigir daqui", arrastar notas e trechos, alinhar compassos,
  andamento por compasso, e uma pista principal cujas correções passam para as outras.
- Cada pista marcada como sincronizada à parte.
- Editor de notas (trastes, técnicas, inserir, apagar, copiar e colar) e de secções na partitura.
- Pista 3D ao estilo do Rocksmith.

### Tons e letra
- Editor de tons com o equipamento do jogo, biblioteca de tons, e os tons das músicas da tua pasta
  `dlc`.
- Tons por pista, mudanças de tom, deteção do tom e sugestões de tom para cada parte.
- Letra do ficheiro GP, do LRCLIB ou da gravação (WhisperX), acertada à voz e editável ao lado da
  partitura.

### Para o jogo
- `.psarc` nativo e jogável (com o Wwise) e projeto do DLC Builder, sempre os dois.
- Dificuldade dinâmica, dedilhação dos acordes e formas de mão.
- Verificação do `.psarc` e instalação na pasta `dlc` do jogo.
- Exportar de volta para Guitar Pro: os andamentos corrigidos numa cópia do teu ficheiro, ou as
  notas editadas num GP5 novo.

### Distribuição
- Licença MIT, avisos de terceiros e aviso legal; página inicial, guia do utilizador e
  documentação técnica em português e inglês; mensagens do `start.bat` nas duas línguas.
