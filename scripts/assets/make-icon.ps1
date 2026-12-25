# Draws the 1024x1024 source icon used by `npx tauri icon`.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$outDir = Join-Path $root 'src-tauri\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outFile = Join-Path $outDir 'icon-source.png'

function New-RoundedRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

$bmp = New-Object System.Drawing.Bitmap 1024, 1024, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)

$green = [System.Drawing.ColorTranslator]::FromHtml('#07C160')
$deep = [System.Drawing.ColorTranslator]::FromHtml('#05A652')
$white = [System.Drawing.Color]::White
$mint = [System.Drawing.ColorTranslator]::FromHtml('#D8F7E5')

# Green rounded app tile with a subtle vertical gradient.
$bgPath = New-RoundedRect 40 40 944 944 210
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.PointF]::new(0, 0)), ([System.Drawing.PointF]::new(0, 1024)), ([System.Drawing.ColorTranslator]::FromHtml('#12D377')), $deep
$g.FillPath($brush, $bgPath)

# Main white bubble (left) with its tail.
$bubble1 = New-RoundedRect 160 220 560 400 112
$g.FillPath([System.Drawing.Brushes]::White, $bubble1)
$tail1 = [System.Drawing.PointF[]]@(
    [System.Drawing.PointF]::new(238, 574),
    [System.Drawing.PointF]::new(214, 724),
    [System.Drawing.PointF]::new(402, 610)
)
$g.FillPolygon([System.Drawing.Brushes]::White, $tail1)

# Second, mint bubble (right) overlapping for depth.
$bubble2 = New-RoundedRect 440 440 424 280 86
$g.FillPath((New-Object System.Drawing.SolidBrush $mint), $bubble2)
$tail2 = [System.Drawing.PointF[]]@(
    [System.Drawing.PointF]::new(742, 672),
    [System.Drawing.PointF]::new(790, 792),
    [System.Drawing.PointF]::new(682, 692)
)
$g.FillPolygon((New-Object System.Drawing.SolidBrush $mint), $tail2)

# Three typing dots in each bubble.
$dot1 = New-Object System.Drawing.SolidBrush $green
$dot2 = New-Object System.Drawing.SolidBrush $deep
foreach ($cx in @(315, 440, 565)) {
    $g.FillEllipse($dot1, $cx - 42, 420 - 42, 84, 84)
}
foreach ($cx in @(566, 652, 738)) {
    $g.FillEllipse($dot2, $cx - 26, 572 - 26, 52, 52)
}

$g.Dispose()
$bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output "icon source -> $outFile"
