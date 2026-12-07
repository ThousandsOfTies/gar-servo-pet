# GarServoPet simulator components

## Motion Studio

### ゲームパッド

画面の仮想スティックをドラッグ・タッチするか、フォーカスして矢印キーで操作できます。
上下は対角ペア、左右は左右差を表示するデモ用の角度配分です。歩行・旋回の実機指令ではありません。
スティックを離すとデモのPWMをOFFにします。Aは中立、Bは停止、Xは対角ペア、Yはウェーブです。

PCにつないだパッドは「接続したゲームパッドを使う」をチェックし、パッドのボタンを一度押して検出させます。
ブラウザが `mapping=standard` として認識する機種の左スティック、十字キー、A/B/X/Yに対応します。
ボタン名は標準配列の位置（下/右/左/上）です。機種本体の印字と一致しない場合があります。
実物パッドを有効にしている間は画面スティックを受け付けません。画面のB停止は引き続き使えます。
APIが利用できない環境では画面操作を利用してください。localhostまたはHTTPSで開くことを推奨します。
参考：[Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API)。

入力開始時と停止後はパッドを中立に戻して全ボタンを離す必要があります。
切断、画面の非表示、ウィンドウのフォーカス喪失で停止します。切断やフォーカス喪失後はチェックを入れ直します。
連続したスティック操作にも20秒の停止を適用します。GARライブは引き続き読み取り専用です。

### 別プロジェクトでの利用

`components/gamepad.js` と `components/gamepad-model.mjs` はサーボ・GAR通信に依存しない入力部品です。
Shadow DOM内に表示スタイルを持ち、次のように読み込めます。

```html
<script type="module" src="./components/gamepad.js"></script>
<gar-gamepad id="pad" button-a-label="開始" button-b-label="停止"></gar-gamepad>
```

`gar-gamepad-input` イベントの `detail` は `{type:'axes', axes:[x,y], source}`、
`{type:'button', button:'a'|'b'|'x'|'y', source}`、または `{type:'stop', source}` です。
軸は-1〜1、上がY負、右がX正。sourceはscreen/keyboard/physicalです。
物理パッドの通知には同時に押されている `pressedButtons` も含まれます。Bの停止優先と
停止後の `cancel()` 呼び出しはProductが担当し、共通部品のBに停止用途は固定しません。
軸イベントは変化時に通知し、ゼロ軸とstopは利用側で停止として扱います。ボタンは押した瞬間のイベントです。
`disabled` 属性で無効化、`cancel()` でポインター入力と物理パッドの受付状態をリセットできます。
再接続時の中立確認と15%のデッドゾーンは部品側、20秒制限とサーボへの割り当ては `studio.js` 側が担当します。
この部品自体は通信も実機制御も行いません。部品の実装は `sources/gar-tools/web-simulator/components/` で共有し、製品側には薄い互換エントリと動作の割当てを残します。

VMなしで動くブラウザデモと、GAR bridgeからの読み取り専用ライブ表示を備えます。
各サーボの角度、対角ペア、ウェーブ、速度変更、停止、16chのPWM詳細を確認できます。
表示は部品の動作プレビューです。重力・接触・歩行の物理シミュレーションや実機制御は行いません。
対角ペアとウェーブは表示用の正弦波で、Cアプリの `air-walk` を実行した結果ではありません。

Productルートから起動（Python 3、追加パッケージ不要）：

```sh
python sources/gar-tools/web-simulator/serve.py --panel sources/gar-servo-pet/simulation/panel --port 8766
```

ブラウザで `http://127.0.0.1:8766` を開きます。HTMLファイルの直接オープンはES modulesの制限があるため、HTTP経由を使用してください。
各 Product が共通のパネルを使うため、同時起動する場合はポートを変えます。

デモは50 Hz・500〜2500 µsを0〜180°へ対応させた表示用モデルです。実機の校正値を読み替えたり保存したりしません。
連動再生は20秒で停止し、タブを非表示にしたときにも停止します。停止時はPWMをOFFと表示して最終角の絵を保持しますが、実機の保持トルクは意味しません。

GARで使うときは既存bridgeのpanel directoryへこの `panel/` を指定し、そのbridgeのURLで開きます。
「GARライブ」または `?mode=live` で同一オリジンの `/ws` を購読します。ブラウザデモが既定です。
ライブ中のスライダー・動作ボタンは無効になり、接続断では値をクリアします。静的プレビュー用HTTPサーバーにはbridgeはありません。
ライブの実行環境・I2C stubの構築は既存GAR側の役割です。この変更は実機やVMへのdeployを行いません。

```sh
node --test tests/servo-model.test.mjs tests/panel-demo.test.mjs tests/gamepad.test.mjs
```

The panel represents individually connectable physical components rather than
the complete robot or an Amazon order.

- `<gar-pca9685 id="pca9685-1" device="/dev/i2c-1" address="0x40">`
  represents one PCA9685 controller board on a VM I2C device.
- `<gar-sg90 id="sg90-1" controller-id="pca9685-1" channel="0">` represents one
  SG90 servo and its connection to a controller output.

The elements consume `init.state.i2c.pca9685` and live `pca9685` messages from
the shared GAR web bridge. The controller/VM is deliberately not represented by
a Product component: in simulation the VM and GarServoPet application take that
role.

The standard HTML `id` is the Product-wide physical component identity. The
`controller-id` attribute references another element by that ID, while `channel`
selects its output. `/dev/i2c-*` belongs to the PCA9685/controller side and must
not be used as an SG90 identity. Custom elements require explicit closing tags
in HTML; do not use `<gar-sg90/>`.

The SG90 angle is a visual estimate derived from the PWM pulse. Set
`min-pulse-us` and `max-pulse-us` after measuring the physical servo and linkage;
the preview defaults are not hardware calibration data.

## Shared components

PCA9685/SG90 の描画、PWM モデル、ゲームパッド入力、読み取り専用通信は gar-tools が所有します。
`studio.js` は `pca9685-1.transport = bridgeClient` で製品の状態を共通部品へ渡します。
SG90 は `controller-id` の ID で選んだ PCA9685 の状態だけを受け取り、App 名や4軸配置を知りません。
共通部品は内部HTMLと既定CSSをShadow DOMに保持します。Productは内部classを参照せず、
`appearance="compact"` / `appearance="channels"` と公開CSS custom propertyだけで表示を選びます。
PCA9685の基板はサーボと同じstageに常時表示し、compactサーボにも接続チャンネルを残します。

`index.html` の import map は Node からも解決できる submodule 相対パスを `/gar-components/` へ対応付けます。
上記の共通サーバー、Linux bridge、VM パネルがこの URL を配信します。`python -m http.server --directory panel` は
共有ファイルを配信しないため使いません。必要な revision の gar-tools を用意した上で起動してください。

4サーボの配置、対角・ウェーブの動作、ゲームパッドの意味、校正値、VM許可コマンドは Product に残します。
他の App は同じ部品を import し、別の `transport` と `controller-id`/`channel` 属性で組み合わせられます。
