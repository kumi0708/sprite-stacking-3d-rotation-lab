**日本語** | [English](README.en.md)

# SKY ROLL — スプライトスタッキング 3D回転ラボ

ドット絵の輪切りを積み重ねて立体に見せる「スプライトスタッキング」を、**どの角度に傾けても消えない**ように拡張したデモです。この技術で動くゲームと、描画の途中をのぞけるラボが入っています。

### ▶ [ブラウザで遊ぶ](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/)

[![ゲーム画面。複葉機が真横に傾いて塔の隙間を抜ける](docs/images/gameplay.gif)](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/)

| [遊ぶ](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/#/play) | [ラボ](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/#/lab) | [しくみ](https://kumi0708.github.io/sprite-stacking-3d-rotation-lab/#/how) |
|---|---|---|
| 複葉機を真横に傾け、塔の隙間を抜けるゲーム | モデルを自由に回し、深度やサンプルを表示。自分のスライス画像も読み込めます | このREADMEの内容を、動く絵で順に見られます |

外部ライブラリもWebGLも使わず、JavaScriptだけで1ピクセルずつ塗っています。モデルもすべてコードで作っており、素材画像はありません。

<table>
<tr>
<td><img src="docs/images/model-biplane.gif" width="138" alt="複葉機"></td>
<td><img src="docs/images/model-dragon.gif" width="138" alt="竜"></td>
<td><img src="docs/images/model-helicopter.gif" width="138" alt="ヘリコプター"></td>
<td><img src="docs/images/model-island.gif" width="138" alt="浮島"></td>
<td><img src="docs/images/model-car.gif" width="138" alt="車"></td>
</tr>
</table>

## 何が問題で、どう解決したか

輪切りの絵には厚みがありません。真横から見ると面積がゼロになり、全部の層が同時に消えます。下は同じ車を同じ角度で回したものです。

![左は平らなスライス、右はボクセル。左は真横で消える](docs/images/flat-vs-solid.gif)

**左**は平らなスライス、**右**は1ピクセルごとに厚み1を与えたものです。真上から見て機首の軸まわりに回したとき、実際に塗られたピクセル数は次のとおりです。

| ロール角 | 平らなスライス | 厚みのあるボクセル |
|---:|---:|---:|
| 0° | 1,318 | 1,318 |
| 30° | 1,290 | 1,296 |
| 60° | 1,005 | 1,029 |
| 80° | 692 | 730 |
| **90°** | **0** | **583** |

ゲームでも、`F` キーでスライス描画に切り替えると同じことが起きます。塔の間で真横になった瞬間に機体が消え、別の向きに回っているプロペラだけが残ります。

![平らなスライスで描いたゲーム画面。機体が消えてプロペラだけが残る](docs/images/gameplay-flat.gif)

## 描画の流れ

```mermaid
flowchart LR
  A[スライスシート] --> B[ボクセル格子]
  B --> C[外側の面だけ抽出]
  C --> D[部品 → 機体 → カメラの順に回転]
  D --> E[4×4サンプルへ塗る<br>深度テスト]
  E --> F[16票の多数決で1色に]
  F --> G[輪郭線を1px]
  subgraph 読み込み時に1回
    A
    B
    C
  end
  subgraph 毎フレーム
    D
    E
    F
    G
  end
```

## 技術をひとつずつ

### 1. 輪切りを積む

モデルを水平に切った絵を用意します。下は車の全18層で、左上が一番下(車輪と床)、最後に絵のあるコマが屋根です(右下の1枚は余白)。

![車の18枚のスライス](docs/images/slices.png)

<table>
<tr>
<td width="50%"><img src="docs/images/layers.gif" width="360" alt="層が離れたり重なったりする車"></td>
<td width="50%"><img src="docs/images/classic.gif" width="360" alt="従来方式で水平に回る車"></td>
</tr>
<tr>
<td>層を離すと、輪切りの積み重ねだと分かります。</td>
<td>従来方式。各層を回して1pxずつ上にずらすだけで立体に見えますが、回せるのは水平方向だけです。</td>
</tr>
</table>

読み込みでは、アルファ値128以上を「中身あり」とします。不透明な黒と空白を取り違えないよう、色は `+1` した値で保存します。

→ [`gridFromSheet`](src/engine.js)

### 2. 外から見える面だけ残す

塗られたピクセルを1×1×1の立方体とみなすと、面は1個につき6枚です。ただし、隣の立方体と接している面は外から見えません。これを読み込み時に一度だけ取り除きます。

<img src="docs/images/faces.gif" width="360" alt="面の向きごとに色分けした車">

色は面の向きを表します。残った面も、カメラに背を向けた向きは毎フレームまとめて飛ばします。6方向のうち、同時に見えるのは最大3方向です。

| モデル | 部品 | ボクセル | 全部の面 | 残した面 | 削減 |
|---|---:|---:|---:|---:|---:|
| 複葉機 | 2 | 3,401 | 20,406 | 4,260 | 79% |
| 竜 | 3 | 6,750 | 40,500 | 7,486 | 82% |
| ヘリコプター | 4 | 6,005 | 36,030 | 4,778 | 87% |
| 浮島 | 2 | 35,945 | 215,670 | 13,268 | 94% |
| 車 | 1 | 11,568 | 69,408 | 5,414 | 92% |

層の間に隠れた上下の面は、捨てずに印を付けて残します。層を離して表示したとき、切り口に穴が開かないようにするためです。

→ [`compile`](src/engine.js)

### 3. 3つの軸で回す

<table>
<tr>
<td><img src="docs/images/axis-roll.gif" width="230" alt="ロール"></td>
<td><img src="docs/images/axis-pitch.gif" width="230" alt="ピッチ"></td>
<td><img src="docs/images/axis-yaw.gif" width="230" alt="ヨー"></td>
</tr>
<tr>
<td><b>ロール</b> 機首の軸まわり</td>
<td><b>ピッチ</b> 左右の軸まわり</td>
<td><b>ヨー</b> 鉛直の軸まわり</td>
</tr>
</table>

座標はXが右、−Yが機首、Zが上です。機体にはロール、ピッチ、ヨーの順に掛けます。順番を変えると「傾いたまま旋回する」動きが崩れます。

```
world = Rz(yaw) · Rx(pitch) · Ry(roll)
画面x = X
画面y = Y·sin(仰角) − Z·cos(仰角)
手前さ = Y·cos(仰角) + Z·sin(仰角)
```

カメラは正射影なので、遠近で大きさが変わりません。1ボクセルがいつも約1ピクセルに収まり、ドット絵の密度が揃います。

→ [`orient`](src/engine.js)、[`rasterize`](src/engine.js)

### 4. 一番手前の面を覚える

上向きの積み木なら下の層から順に描けば済みますが、回転すると層の順番と前後関係が一致しなくなります。そこで、サンプルごとに「今までで一番手前の距離」を記録し、それより手前のときだけ上書きします。

<table>
<tr>
<td width="50%"><img src="docs/images/heli-color.png" width="360" alt="ヘリコプターの完成図"></td>
<td width="50%"><img src="docs/images/heli-depth.png" width="360" alt="ヘリコプターの深度"></td>
</tr>
<tr>
<td>完成した絵</td>
<td>深度バッファ。明るいほど手前</td>
</tr>
</table>

立方体の面は、画面上では平行四辺形になります。サンプルの中心を面の座標 `(a, b)` に戻し、両方が ±0.5 に入っていれば面の内側です。

```js
const a = (dx * vy - dy * vx) * inv, b = (dy * ux - dx * uy) * inv;
if (a > 0.500001 || a < -0.500001 || b > 0.500001 || b < -0.500001) continue;
const dist = cz + a * uz + b * vz;   // 面の上での奥行き
if (dist <= depth[k]) continue;      // すでに手前の面がある
```

ローター、胴体、脚のように部品が分かれていても、同じ深度バッファを使うので正しく重なります。描く順番は結果に影響しません。

→ [`drawFaces`](src/engine.js)

### 5. 16個のサンプルで多数決をとる

傾いた面は、ピクセルの境目をまたぎます。1点だけ調べると回転中に縁がちらつくため、1ピクセルを4×4に分けて調べます。問題は、16個の色をどうやって1色に決めるかです。

<table>
<tr>
<td><img src="docs/images/vote-samples.png" width="260" alt="4×4のサンプル"></td>
<td><img src="docs/images/vote-majority.png" width="260" alt="多数決の結果"></td>
<td><img src="docs/images/vote-average.png" width="260" alt="平均の結果"></td>
</tr>
<tr>
<td>16サンプル。格子1マスが最終的な1ピクセル</td>
<td><b>多数決</b>。一番多い色をそのまま使う</td>
<td><b>平均</b>。元にない中間色が増えてぼやける</td>
</tr>
</table>

複葉機の1コマで使われた色は、多数決で**48色**、平均では**442色**でした。票が同じときは、RGB値が小さい色に決めます。決め方を固定しておくと、同じ姿勢からはいつも同じ絵が出ます。

形は色と別に判定します。16個のうち8個以上が埋まっていれば「中」です。それだけではローターの羽のような細い部分が途切れるので、4個以上あって両隣より濃いピクセルも残します。

→ [`resolve`](src/engine.js)

### 6. 色の階段で陰影をつける

元の記事のくっきりモードには陰影がありません。このデモでは、色数を保ったまま光を当てる処理を加えました。1色につき7段の階調を先に作り、面が光を向く度合いで段を選びます。暗い段は青紫へ、明るい段は黄色へ寄せています。

<img src="docs/images/ramps.png" width="450" alt="6色ぶんの7段階の階調">

<table>
<tr>
<td width="50%"><img src="docs/images/light-off.png" width="360" alt="陰影なしの浮島"></td>
<td width="50%"><img src="docs/images/light-on.png" width="360" alt="陰影ありの浮島"></td>
</tr>
<tr>
<td>陰影なし</td>
<td>陰影あり</td>
</tr>
</table>

へこみの暗さ(環境遮蔽)は、面のすぐ外側にある8マスの埋まり具合から読み込み時に求め、0〜2段暗くします。光の向きは世界に固定しているので、機体が回ると明るい面も入れ替わります。窓の明かりや水晶は「発光色」として、いつも元の色のままにします。

→ [`makeRamp`](src/engine.js)

### 7. 輪郭線は最後に一度だけ

<table>
<tr>
<td width="50%"><img src="docs/images/outline-off.png" width="360" alt="輪郭線なしの竜"></td>
<td width="50%"><img src="docs/images/outline-on.png" width="360" alt="輪郭線ありの竜"></td>
</tr>
<tr>
<td>輪郭線なし</td>
<td>輪郭線あり</td>
</tr>
</table>

スライスごとに輪郭を描くと、内側が線だらけになります。全部の部品を描き終えて形が決まったあと、外側に接する空きピクセルだけを塗ります。

→ [`resolve`](src/engine.js)

### 8. 部品を別々に動かす

<img src="docs/images/parts.gif" width="400" alt="羽ばたく竜">

竜の翼は付け根、プロペラは軸の中心を支点にして先に回し、そのあと機体と一緒に回します。部品ごとに別の格子なので、ヘリの胴体と脚の間のような隙間も埋まりません。

→ [`pose`](src/models.js)、各モデルは [`src/models.js`](src/models.js)

### 9. ゲームに組み込む

![夕暮れの海と、並んだ塔](docs/images/scene-dusk.png)

| しくみ | やっていること |
|---|---|
| スプライトキャッシュ | 毎フレーム描き直すのは自機と影だけ。塔、島、星、機雷は角度ごとに一度描いて使い回す |
| 形の合う影 | 同じ機体を真上から描き、1色にして海面に置く。傾けると影も細くなる |
| 傾きで変わる当たり判定 | 翼の幅は <code>abs(cos(roll))·18 + abs(sin(roll))·7</code>。真横なら隙間を抜けられる |
| 水面 | 波の周期を揃え、上下左右にも時間的にも継ぎ目なくつながる12コマを起動時に作る |
| 映り込みと時刻 | 塔を上下反転して薄く重ね、昼、夕焼け、宵の色を乗算する |

→ [`src/game.js`](src/game.js)

## 遊び方

| 操作 | 動き |
|---|---|
| 矢印キー、`WASD`、ドラッグ | 移動 |
| `Space` を長押し(スマホはロールボタン) | 真横のまま飛ぶ。塔の隙間を抜けると +300。揚力ゲージが切れると元に戻る |
| `Space` を短く押す | 横転。弾をはね返し、近くの星を吸い寄せる |
| `F` | 平らなスライスとボクセルを切り替え |
| `M` | 消音 |

## 描画の速さ

1フレームの描画にかかった時間の中央値です(Apple M2、Node.js 24、4×4サンプル、輪郭線と陰影あり、120コマ)。

| 複葉機 | 竜 | ヘリコプター | 浮島 | 車 |
|---:|---:|---:|---:|---:|
| 0.35 ms | 0.79 ms | 0.51 ms | 1.06 ms | 0.44 ms |

## 手元で動かす

Node.jsがあれば、インストール作業は不要です。

```bash
npm start
```

`http://localhost:5178` を開いてください。

```bash
npm test
```

面の数、真横での面積、360°すべてで消えないこと、前後関係、パレットが保たれることなど10項目を確かめます。

```bash
npm run docs
```

このREADMEの解説図を、デモと同じレンダラーで作り直します(ゲーム画面の4枚はブラウザで撮影したものです)。表の数値は `node tools/measure.mjs` で測れます。

### 自分の絵を使う

同じ大きさの輪切りを、**一番下の層を左端にして**横一列に並べたPNGを用意します。機首は上向きです。ラボの「自分のスライス画像を読み込む」で枚数を指定すると、そのまま回せます。試すなら [`examples/car-18layers.png`](examples/car-18layers.png)(18枚)をどうぞ。画像はブラウザの中だけで処理し、どこにも送信しません。

コードから使う場合:

```js
import { Target, compile, gridFromSheet, render, toRGBA } from './src/engine.js';

const mesh = compile(gridFromSheet(imageData, 18)); // 読み込み時に1回
const target = new Target(80);                      // 80×80ピクセル
render(target, [{ mesh }], { yaw: -35, roll: 90, elev: 36 });
ctx.putImageData(new ImageData(toRGBA(target.out), 80, 80), 0, 0);
```

## ファイル構成

| 場所 | 内容 |
|---|---|
| [`src/engine.js`](src/engine.js) | レンダラー本体。ブラウザにもNode.jsにも依存しない |
| [`src/models.js`](src/models.js) | コードで彫ったモデル |
| [`src/game.js`](src/game.js) | ゲーム |
| [`src/lab.js`](src/lab.js)、[`src/how.js`](src/how.js) | ラボと、しくみの画面 |
| [`tests/`](tests) | 自動テスト |
| [`tools/`](tools) | 図の生成(PNGとGIFの書き出しも自作)、計測、確認用サーバー |

## 参考

SpriteCookの記事 [Sprite stacking with full 3D rotation](https://www.spritecook.ai/blog/sprite-stacking-3d-rotation) の考え方を元にしています。コード、モデル、図はこのリポジトリのために新しく作ったもので、記事の画像やコードは含みません。陰影の階調、環境遮蔽、ゲームは独自に加えた部分です。
