# Spellingabout

Sandbox de magia em primeira pessoa numa cidade medieval procedural desenhada a nanquim.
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
| F ou Espaço×2 | voar (Espaço sobe, C desce) |
| G (segurar) | grimório: câmera lenta, desenhe com o botão esquerdo ou escolha um gesto e solte G |
| Segurar o clique | mirar em câmera lenta: prévia dos alvos, Q/E ou roda giram o corte (ou mudam o tamanho do buraco negro / monólito), botão direito cancela, soltar lança |
| 1–0 / roda do mouse | escolher feitiço |
| R | rebobinar (tudo volta ao lugar) |
| N | novo mundo · Esc: menu (skins, mundo, grimório, ajustes) |

## Céu

- As **nuvens** são peças como as casas: o Corte Espacial as fatia e as metades flutuam sem gravidade.
- Trace o corte **passando pelo Sol** (na mira aparece um alvo em volta dele): o Sol explode e o mundo fica escuro, preto com contornos brancos, janelas acesas e estrelas. **Rebobinar (R)** traz a luz de volta.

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

Gestos da roda: Empurrar, Apontar, Estalar, Dobrar, Punho (impacto sísmico), Erguer, Garra (atração), Pinça (rebobinar).

## Como funciona

- `src/convex.js`: toda peça destrutível é um poliedro convexo; o corte é um corte exato por plano (com tampa), a fratura são cortes aleatórios.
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

Todos os sons em `public/sfx` foram montados em camadas a partir de gravações reais em domínio público (CC0) do freesound.org. Lista em `public/sfx/CREDITS.md`; para refazer: `python3 tools/fetch_sfx.py sfx_src && python3 tools/build_sfx.py sfx_src public/sfx`.

## Arte de referência

`assets-src/zimage/` guarda três mãos geradas com Z-Image Turbo durante os testes (relaxada, empurrando, palma), para uso futuro.
