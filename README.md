# Spellingabout

Sandbox de magia em primeira pessoa num pequeno planeta com uma cidade medieval procedural desenhada a nanquim.
Segure **G**, desenhe uma forma no ar com a mão (tinta preta) ou escolha um gesto, e o feitiço destrói o cenário.

## Rodar

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar. `npm run build` gera a versão estática em `dist/`.

## Controles

| Tecla | Ação |
|---|---|
| WASD / Shift / Espaço | andar / correr / pular |
| Q | dash (empurra o que estiver no caminho) |
| F ou Espaço×2 | voar (Espaço sobe, C desce; quanto mais alto, mais rápido: dá para sair de órbita) |
| G (segurar) | grimório: câmera lenta, desenhe com o botão esquerdo ou escolha um gesto e solte G |
| Segurar o clique | mirar em câmera lenta: prévia dos alvos; a roda gira o corte, muda o tamanho (fogo, gelo, túnel, buraco negro, monólito) ou o fator de Encolher/Aumentar; botão direito cancela, soltar lança |
| 1–0, Z X V B / roda do mouse | escolher feitiço |
| R | rebobinar (tudo volta ao lugar) |
| N | novo mundo · Esc: menu (skins, mundo, grimório, ajustes) |

## O planeta

O mapa é uma esfera: a cidade fica no "polo norte" e dá para dar a volta ao mundo andando (colinas, florestas, ruínas e um círculo de pedras no lado oposto). A gravidade aponta para o centro e o lado longe do Sol é noite (papel preto, linhas brancas, estrelas).

Voe alto para sair de órbita: o céu vira espaço, o planeta aparece inteiro e os outros planetas ficam ao alcance. Cada um tem sua cor e uma cidade num estilo próprio — adobe com domos, cidade-templo com pirâmide e obeliscos, bosque de cogumelos gigantes, vila de palafitas com faróis, cidade de cristal com ilhas flutuantes ou vila de pagodes (`src/alienarch.js`). Chegando perto, a gravidade deles assume: dá para pousar, andar e destruir a cidade como a de casa.

Um planeta inteiro só se corta **em órbita** (fora do chão, bem acima da superfície e perto dele): de lá o Corte ou a Perfuração o atravessam, ele perde a gravidade e as metades — com a cidade — vagam pelo espaço. Do chão, ou com lança, raio e explosões, só as construções quebram.

## Céu

- As **nuvens** são peças como as casas: o Corte Espacial as fatia e as metades flutuam sem gravidade.
- Trace o corte **passando pelo Sol** (na mira aparece um alvo em volta dele): o Sol explode e o mundo fica escuro, preto com contornos brancos, janelas acesas e estrelas. **Rebobinar (R)** traz a luz de volta.
- **Um novo Sol**: mire a Bola de Fogo e gire a roda até o máximo (vira uma estrela). Jogada no céu, ela sobe e vira o Sol, iluminando o lado de onde veio; jogada no chão, é um cataclismo.

## Aldeões

Moradores feitos de blocos convexos andam pelas ruas, param para conversar e fogem de braços para cima quando veem magia ou uma explosão. Como o resto da cidade, podem ser fatiados, explodidos, congelados e arremessados (por dentro são só tinta). Voltam depois de um tempo, longe de você, ou todos de uma vez com **Rebobinar**.

## Formas → feitiços

| Forma | Feitiço |
|---|---|
| linha reta | Corte Espacial: fatia tudo no plano traçado, as partes flutuam e depois desabam |
| ▲ | Bola de Fogo |
| ▽ | Lança de Gelo (perfura) |
| círculo | Singularidade (buraco negro; tamanho do círculo importa) |
| zigue-zague | Relâmpago encadeado |
| quadrado | Monólito conjurado |
| espiral | Parar o Tempo |
| arco "(" | Repulsão |
| V | Chuva de Meteoros |
| Λ | Dobra Espacial (teleporte) |
| linha curta | Talho: corte pequeno, só perto do ponto mirado |
| ponto (um toque) | Perfuração Espacial: túnel reto através de tudo à frente (até planetas) |
| "S" | Velocidade Divina: você dispara, o mundo quase para, rastro de ecos coloridos |

Gestos da roda: Empurrar, Apontar, Estalar, Dobrar, Punho (impacto sísmico), Erguer, Garra (atração), Pinça (rebobinar), Crescer (Encolher / Aumentar: o que estiver na mira, ou você mesmo mirando o céu) e Correr (Velocidade Divina).

Bola de Fogo, Lança de Gelo e Perfuração crescem com a roda do mouse durante a mira: mais tamanho, mais estrago.

## Como funciona

- `src/convex.js`: toda peça destrutível é um poliedro convexo; o corte é um corte exato por plano (com tampa), a fratura são cortes aleatórios.
- `src/planet.js`: o mapa plano da cidade embrulhado numa esfera (mapa exponencial no polo), "para cima" local e gravidade de cada corpo; `src/planets.js`: os outros planetas.
- `src/world.js`: física Rapier, peças estáticas mescladas por chunk (poucos draw calls), ativação de prédios, flutuação, rebobinar. Destroços que param de se mexer voltam a ser mesclados num chunk próprio e ganham malha de novo quando acordam.
- `src/npcs.js`: aldeões: cada parte do corpo é uma peça cinemática posicionada por juntas (caminhada, pausa, pânico); quando um feitiço toca qualquer parte, o corpo inteiro vira peças dinâmicas.
- `src/citygen.js`: cidade procedural por semente: casas, torres e muralhas tortas, campanários, arcada, moinhos, fazendas, torres de vigia, castelo no morro, círculos de pedra e nuvens (inclinação e torção por andar; as fachadas desenhadas acompanham) (ruas radiais e anéis, casas enxaimel, muralha, portões, catedral com andaimes, aqueduto, árvores).
- `src/main.js`: resolução dinâmica: a escala de renderização cai quando os quadros demoram e volta quando sobra folga.
- `src/materials.js` + `src/post.js`: luz do three.js redesenhada como hachura em camadas, fachadas, papel, contorno de tinta com "line boil", impact frame, lente do buraco negro, filtro Kuwahara no estilo óleo.
- `src/spritehand.js`: mão em primeira pessoa feita dos quadros das folhas de sprites desenhadas (`assets-src/fps_hands_sheet.webp` para parado/andando/gestos e `assets-src/fps_hands_spells_sheet.webp` com uma sequência por feitiço: bola de fogo, gelo, raio, corte, tempo, gravidade, teleporte...), recortados por `tools/build_hand_frames.py` (só a mão: fumaça e borrões são descartados pela nitidez; ampliação EDSR 4×; retraçados como linhas de pena; quadros com o braço vindo da esquerda são espelhados). O shader mapeia o desenho para papel/tinta do estilo atual, prolonga a manga até a borda da tela e faz as linhas "ferverem" a 12 fps. Pipeline inspirado em [huashu-art-motion](https://github.com/alchaincyf/huashu-art-motion) (quadro como região, 12 fps) e [claude-drawing-skill](https://github.com/cloveric/claude-drawing-skill) (boil do cartoon).
- `src/aim.js`: mira segurando o clique (câmera lenta + marcadores).
- `src/recognizer.js`: reconhecimento de formas de um traço.
- `src/spells.js`, `src/vfx.js`, `src/audio.js`: feitiços, partículas e áudio posicional.

## Sons

Todos os sons em `public/sfx` foram montados em camadas a partir de gravações reais em domínio público (CC0) do freesound.org. Lista em `public/sfx/CREDITS.md`; para refazer: `python3 tools/fetch_sfx.py sfx_src && python3 tools/build_sfx.py sfx_src public/sfx`. O build corta o silêncio antes de cada golpe (soaria como atraso), iguala o volume das variações de um mesmo impacto (LUFS) e confere o pico depois da compressão em MP3 para nada estourar.

## Arte de referência

`assets-src/zimage/` guarda três mãos geradas com Z-Image Turbo durante os testes (relaxada, empurrando, palma), para uso futuro.
