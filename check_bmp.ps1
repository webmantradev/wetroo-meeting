Add-Type -AssemblyName System.Drawing
$bmp = [System.Drawing.Bitmap]::FromFile('C:\Users\PC\Downloads\wetroo-logo.png')
Write-Host "Width: $($bmp.Width), Height: $($bmp.Height)"
$c1 = $bmp.GetPixel(100, 100)
Write-Host "Center Pixel: R=$($c1.R) G=$($c1.G) B=$($c1.B) A=$($c1.A)"
$c2 = $bmp.GetPixel(10, 10)
Write-Host "Corner Pixel: R=$($c2.R) G=$($c2.G) B=$($c2.B) A=$($c2.A)"
$c3 = $bmp.GetPixel(100, 50)
Write-Host "P(100,50): R=$($c3.R) G=$($c3.G) B=$($c3.B) A=$($c3.A)"
$c4 = $bmp.GetPixel(100, 150)
Write-Host "P(100,150): R=$($c4.R) G=$($c4.G) B=$($c4.B) A=$($c4.A)"
$bmp.Dispose()
