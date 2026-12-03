﻿﻿﻿# 使用本机 Android SDK + Android Studio JBR / JDK8 构建坦克大战 WebView 插件 APK（无 Gradle）
# 用法: powershell -ExecutionPolicy Bypass -File android\build.ps1 [-Install] [-Clean]
param(
  [switch]$Install,
  [switch]$Clean
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SDK = "D:\Android\Sdk"
$BT = Join-Path $SDK "build-tools\37.0.0"      # 37 的 d8 才能处理本 SDK 的 class
$AAPT2_BT = Join-Path $SDK "build-tools\34.0.0"
$PLATFORM = Join-Path $SDK "platforms\android-34\android.jar"
$JBR = "C:\Program Files\Android\Android Studio\jbr"
$JDK8 = "C:\Program Files\Java\jdk1.8.0_202"
$KEYSTORE = Join-Path $env:USERPROFILE ".android\debug.keystore"
$DEVICE = "192.168.110.223:5555"
$PKG = "com.tank.game"

# 正式签名配置（android\signing.properties 不入库；缺失时回退 debug 签名）
$SigningProps = Join-Path $PSScriptRoot "signing.properties"
$SignCfg = $null
if (Test-Path $SigningProps) {
  $SignCfg = @{}
  Get-Content $SigningProps -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#=][^=]*)=(.*)$') { $SignCfg[$matches[1].Trim()] = $matches[2].Trim() }
  }
}

$Libs = Join-Path $PSScriptRoot "libs"
$Out = Join-Path $PSScriptRoot "build"
$Assets = Join-Path $Out "assets"
$Classes = Join-Path $Out "classes"
$Dex = Join-Path $Out "dex"

# ---------- 0. 依赖（JitPack SDK + Maven Central 依赖） ----------
$Deps = @{
  "ultrabarIntegrated-1.1.0.jar"          = "https://jitpack.io/com/github/yaobin-kid/ultrabarIntegrated/1.1.0/ultrabarIntegrated-1.1.0.jar"
  "netty-common-4.1.94.Final.jar"         = "https://repo1.maven.org/maven2/io/netty/netty-common/4.1.94.Final/netty-common-4.1.94.Final.jar"
  "netty-buffer-4.1.94.Final.jar"         = "https://repo1.maven.org/maven2/io/netty/netty-buffer/4.1.94.Final/netty-buffer-4.1.94.Final.jar"
  "netty-resolver-4.1.94.Final.jar"       = "https://repo1.maven.org/maven2/io/netty/netty-resolver/4.1.94.Final/netty-resolver-4.1.94.Final.jar"
  "netty-transport-4.1.94.Final.jar"      = "https://repo1.maven.org/maven2/io/netty/netty-transport/4.1.94.Final/netty-transport-4.1.94.Final.jar"
  "netty-codec-4.1.94.Final.jar"          = "https://repo1.maven.org/maven2/io/netty/netty-codec/4.1.94.Final/netty-codec-4.1.94.Final.jar"
  "netty-handler-4.1.94.Final.jar"        = "https://repo1.maven.org/maven2/io/netty/netty-handler/4.1.94.Final/netty-handler-4.1.94.Final.jar"
  "netty-transport-native-unix-common-4.1.94.Final.jar" = "https://repo1.maven.org/maven2/io/netty/netty-transport-native-unix-common/4.1.94.Final/netty-transport-native-unix-common-4.1.94.Final.jar"
  "jackson-databind-2.15.2.jar"           = "https://repo1.maven.org/maven2/com/fasterxml/jackson/core/jackson-databind/2.15.2/jackson-databind-2.15.2.jar"
  "jackson-core-2.15.2.jar"               = "https://repo1.maven.org/maven2/com/fasterxml/jackson/core/jackson-core/2.15.2/jackson-core-2.15.2.jar"
  "jackson-annotations-2.15.2.jar"        = "https://repo1.maven.org/maven2/com/fasterxml/jackson/core/jackson-annotations/2.15.2/jackson-annotations-2.15.2.jar"
  "slf4j-api-2.0.7.jar"                   = "https://repo1.maven.org/maven2/org/slf4j/slf4j-api/2.0.7/slf4j-api-2.0.7.jar"
  "slf4j-simple-2.0.7.jar"                = "https://repo1.maven.org/maven2/org/slf4j/slf4j-simple/2.0.7/slf4j-simple-2.0.7.jar"
}
New-Item -ItemType Directory -Force -Path $Libs | Out-Null
foreach ($name in $Deps.Keys) {
  $dest = Join-Path $Libs $name
  if (-not (Test-Path $dest)) {
    Write-Host "  下载依赖 $name"
    & curl.exe -sL -o $dest $Deps[$name]
  }
}
$LibJars = Get-ChildItem $Libs -Filter *.jar | ForEach-Object { $_.FullName }

if ($Clean -and (Test-Path $Out)) { Remove-Item $Out -Recurse -Force }
if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Assets, $Classes, $Dex | Out-Null

Write-Host "[1/6] 复制 Web 资源到 assets..."
Copy-Item (Join-Path $RepoRoot "index.html") $Assets
Copy-Item (Join-Path $RepoRoot "style.css") $Assets
Copy-Item (Join-Path $RepoRoot "audio.js") $Assets
Copy-Item (Join-Path $RepoRoot "game.js") $Assets
# 音效资源：aapt2/Android 资源查找不支持中文与子目录反斜杠，打包时放到 assets 根目录用 ASCII 名
Copy-Item (Join-Path $RepoRoot "docs\音效\发射音效.mp3") (Join-Path $Assets "fire.mp3")
Copy-Item (Join-Path $RepoRoot "docs\音效\击中目标音效.mp3") (Join-Path $Assets "hit.mp3")
# 排除 slf4j 的 META-INF 冲突文件由 aapt2/jar 阶段天然规避（apk 资源不合并 META-INF）

Write-Host "[2/6] 编译 Java..."
$sources = @("MainActivity.java", "ModuleBridge.java", "UltrabarPluginService.java") |
  ForEach-Object { Join-Path $PSScriptRoot $_ }
$cp = ($LibJars -join ";")
& (Join-Path $JDK8 "bin\javac.exe") -encoding UTF-8 -nowarn `
  -source 8 -target 8 -bootclasspath $PLATFORM -classpath $cp `
  -d $Classes @sources
if ($LASTEXITCODE -ne 0) { throw "javac 失败" }

Write-Host "[3/6] dex（应用 + SDK + 依赖）..."
$Env:JAVA_HOME = $JBR
$appClasses = Get-ChildItem -Path $Classes -Recurse -Filter *.class | ForEach-Object { $_.FullName }
$inputs = @($appClasses) + $LibJars
& (Join-Path $BT "d8.bat") --release --lib $PLATFORM --min-api 21 --output $Dex @inputs
if ($LASTEXITCODE -ne 0) { throw "d8 失败" }

Write-Host "[4/6] 编译资源与打包..."
$CompiledRes = Join-Path $Out "compiled_res.zip"
& (Join-Path $AAPT2_BT "aapt2.exe") compile --dir (Join-Path $PSScriptRoot "res") -o $CompiledRes
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

$Unsigned = Join-Path $Out "unsigned.apk"
& (Join-Path $AAPT2_BT "aapt2.exe") link -o $Unsigned `
  -I $PLATFORM `
  --manifest (Join-Path $PSScriptRoot "AndroidManifest.xml") `
  -A $Assets `
  $CompiledRes `
  --min-sdk-version 21 --target-sdk-version 34 `
  --version-code 1 --version-name 1.0.0
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

& (Join-Path $JBR "bin\jar.exe") uf $Unsigned -C $Dex .
if ($LASTEXITCODE -ne 0) { throw "写入 dex 失败" }

Write-Host "[5/6] 对齐与签名..."
$Aligned = Join-Path $Out "aligned.apk"
& (Join-Path $AAPT2_BT "zipalign.exe") -f 4 $Unsigned $Aligned
if ($LASTEXITCODE -ne 0) { throw "zipalign 失败" }

$Apk = Join-Path $Out "TankBattle-1.0.0.apk"
if ($SignCfg) {
  Write-Host "  使用正式签名: $($SignCfg.storeFile)"
  & (Join-Path $AAPT2_BT "apksigner.bat") sign `
    --ks $SignCfg.storeFile `
    --ks-pass "pass:$($SignCfg.storePassword)" `
    --key-pass "pass:$($SignCfg.keyPassword)" `
    --ks-key-alias $SignCfg.keyAlias `
    --out $Apk $Aligned
} else {
  Write-Host "  未找到 signing.properties，使用 debug 签名（不可用于上架）"
  & (Join-Path $AAPT2_BT "apksigner.bat") sign `
    --ks $KEYSTORE --ks-pass pass:android --key-pass pass:android `
    --ks-key-alias androiddebugkey `
    --out $Apk $Aligned
}
if ($LASTEXITCODE -ne 0) { throw "apksigner 失败" }

$size = [math]::Round((Get-Item $Apk).Length / 1MB, 2)
Write-Host "[6/6] 完成: $Apk ($size MB)"

if ($Install) {
  Write-Host "安装到 $DEVICE ..."
  adb -s $DEVICE install -r $Apk
  adb -s $DEVICE shell am force-stop $PKG
  adb -s $DEVICE shell am start -n "$PKG/.MainActivity"
}
