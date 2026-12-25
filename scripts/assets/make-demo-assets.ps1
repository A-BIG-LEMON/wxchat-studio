# Generates the two original demo raster assets and embeds them as data URLs.
# They are drawn from scratch here: no third-party pictures or emoji artwork.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$assets = Join-Path $root 'src\assets'
New-Item -ItemType Directory -Force -Path $assets | Out-Null

function Get-Color([string]$hex) {
    return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $p = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

# ---- Demo photo: a warm lakeside sunset (640 x 400 JPEG) -------------------
$photoPath = Join-Path $assets 'demo-sunset.jpg'
$bmp = [System.Drawing.Bitmap]::new(640, 400)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$rect = [System.Drawing.Rectangle]::new(0, 0, 640, 400)
$sky = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, (Get-Color '#6D7CCB'), (Get-Color '#FFB684'), [single]90)
$blend = [System.Drawing.Drawing2D.ColorBlend]::new()
$blend.Colors = [System.Drawing.Color[]]@((Get-Color '#5E73C4'), (Get-Color '#B07CC4'), (Get-Color '#FF8E7F'), (Get-Color '#FFD08F'))
$blend.Positions = [single[]]@(0.0, 0.38, 0.72, 1.0)
$sky.InterpolationColors = $blend
$g.FillRectangle($sky, $rect)

$halo = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(50, 255, 242, 196))
$g.FillEllipse($halo, 286, 150, 168, 168)
$sun = [System.Drawing.SolidBrush]::new((Get-Color '#FFF1BF'))
$g.FillEllipse($sun, 308, 172, 124, 124)

$cloud = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(75, 255, 236, 235))
foreach ($c in @(@(64, 98, 168, 24), @(108, 82, 168, 30), @(448, 128, 138, 20), @(482, 112, 128, 28), @(18, 180, 122, 18))) {
    $g.FillEllipse($cloud, [int]$c[0], [int]$c[1], [int]$c[2], [int]$c[3])
}

$farPts = [System.Drawing.PointF[]]@(
    [System.Drawing.PointF]::new(0, 284), [System.Drawing.PointF]::new(88, 250),
    [System.Drawing.PointF]::new(170, 268), [System.Drawing.PointF]::new(278, 226),
    [System.Drawing.PointF]::new(382, 270), [System.Drawing.PointF]::new(478, 242),
    [System.Drawing.PointF]::new(560, 268), [System.Drawing.PointF]::new(640, 246),
    [System.Drawing.PointF]::new(640, 330), [System.Drawing.PointF]::new(0, 330)
)
$g.FillPolygon([System.Drawing.SolidBrush]::new((Get-Color '#6A5F9F')), $farPts)

$nearPts = [System.Drawing.PointF[]]@(
    [System.Drawing.PointF]::new(0, 304), [System.Drawing.PointF]::new(74, 292),
    [System.Drawing.PointF]::new(158, 312), [System.Drawing.PointF]::new(256, 292),
    [System.Drawing.PointF]::new(344, 320), [System.Drawing.PointF]::new(438, 298),
    [System.Drawing.PointF]::new(540, 314), [System.Drawing.PointF]::new(640, 292),
    [System.Drawing.PointF]::new(640, 342), [System.Drawing.PointF]::new(0, 342)
)
$g.FillPolygon([System.Drawing.SolidBrush]::new((Get-Color '#393A70')), $nearPts)

$lakeRect = [System.Drawing.Rectangle]::new(0, 332, 640, 68)
$lake = [System.Drawing.Drawing2D.LinearGradientBrush]::new($lakeRect, (Get-Color '#F3A28C'), (Get-Color '#5362A0'), [single]90)
$g.FillRectangle($lake, $lakeRect)
$reflect = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(95, 255, 233, 175))
foreach ($s in @(@(300, 346, 140, 6), @(320, 360, 100, 5), @(286, 374, 150, 5), @(332, 388, 70, 4))) {
    $g.FillEllipse($reflect, [int]$s[0], [int]$s[1], [int]$s[2], [int]$s[3])
}

$dark = [System.Drawing.SolidBrush]::new((Get-Color '#1F2144'))
$g.FillRectangle($dark, 0, 390, 640, 10)
foreach ($i in 0..12) {
    $x = 24 + $i * 13
    $h = 30 + (($i * 37) % 42)
    $g.FillRectangle($dark, $x, 394 - $h, 3, $h)
    $g.FillEllipse($dark, $x - 3, 388 - $h, 9, 18)
}
$g.Dispose()
$jpgEncoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$encParams = [System.Drawing.Imaging.EncoderParameters]::new(1)
$encParams.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]84)
$bmp.Save($photoPath, $jpgEncoder, $encParams)
$bmp.Dispose()

# ---- Demo sticker: original round bear + a short reply (220 x 220 transparent PNG)
$stickerPath = Join-Path $assets 'demo-sticker.png'
$bmp = [System.Drawing.Bitmap]::new(220, 220, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::Transparent)

$cream = [System.Drawing.SolidBrush]::new((Get-Color '#FFF1C7'))
$brown = [System.Drawing.SolidBrush]::new((Get-Color '#9B633D'))
$tan = [System.Drawing.SolidBrush]::new((Get-Color '#FFD591'))
$cheek = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(190, 255, 145, 134))
$ink = [System.Drawing.SolidBrush]::new((Get-Color '#4B2D21'))
$white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
$green = [System.Drawing.SolidBrush]::new((Get-Color '#07A857'))

$g.FillEllipse($brown, 38, 28, 56, 56)
$g.FillEllipse($brown, 126, 28, 56, 56)
$g.FillEllipse($tan, 50, 40, 32, 32)
$g.FillEllipse($tan, 138, 40, 32, 32)
$g.FillEllipse($brown, 28, 50, 164, 140)
$g.FillEllipse($cream, 38, 62, 144, 118)
$g.FillEllipse($ink, 75, 108, 14, 19)
$g.FillEllipse($ink, 131, 108, 14, 19)
$g.FillEllipse($white, 79, 111, 5, 6)
$g.FillEllipse($white, 135, 111, 5, 6)
$g.FillEllipse($cheek, 53, 134, 26, 14)
$g.FillEllipse($cheek, 141, 134, 26, 14)
$g.FillEllipse($tan, 94, 130, 32, 24)
$g.FillEllipse($ink, 105, 135, 10, 7)
$pen = [System.Drawing.Pen]::new((Get-Color '#4B2D21'), [single]3.5)
$pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$g.DrawArc($pen, 97, 143, 13, 12, 0, 180)
$g.DrawArc($pen, 110, 143, 13, 12, 0, 180)

# White pill with green outline and a short message.
$pill = New-RoundedPath 34 166 152 44 20
$g.FillPath($white, $pill)
$outline = [System.Drawing.Pen]::new((Get-Color '#07C160'), [single]4)
$g.DrawPath($outline, $pill)
$font = [System.Drawing.Font]::new('Microsoft YaHei UI', [single]24, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$format = [System.Drawing.StringFormat]::new()
$format.Alignment = [System.Drawing.StringAlignment]::Center
$format.LineAlignment = [System.Drawing.StringAlignment]::Center
$replyText = -join ([char[]](0x6536, 0x5230, 0xFF01))
$g.DrawString($replyText, $font, $green, [System.Drawing.RectangleF]::new(34, 164, 152, 46), $format)
$g.Dispose()
$bmp.Save($stickerPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# ---- Embed as TypeScript constants -----------------------------------------
$photoB64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($photoPath))
$stickerB64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($stickerPath))
$lines = @(
    '// AUTO-GENERATED by scripts/assets/make-demo-assets.ps1. Original artwork drawn for this project.',
    "export const DEMO_PHOTO_DATA_URL = 'data:image/jpeg;base64,$photoB64';",
    "export const DEMO_STICKER_DATA_URL = 'data:image/png;base64,$stickerB64';"
)
[IO.File]::WriteAllLines((Join-Path $assets 'demoAssets.ts'), $lines, [System.Text.UTF8Encoding]::new($false))
Write-Output ("photo JPEG bytes: " + (Get-Item $photoPath).Length)
Write-Output ("sticker PNG bytes: " + (Get-Item $stickerPath).Length)
Write-Output ("embedded -> " + (Join-Path $assets 'demoAssets.ts'))
