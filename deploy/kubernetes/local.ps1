[CmdletBinding()]
param(
    [Parameter(Mandatory)][string] $Kubeconfig,
    [Parameter(Mandatory)][string] $FrontendImage,
    [Parameter(Mandatory)][string] $BackendImage,
    [string] $Kubectl = 'kubectl',
    [string] $Kind = 'kind',
    [ValidateRange(1024,65535)][int] $Port = 28290,
    [switch] $VerifyRollback
)

$ErrorActionPreference = 'Stop'
$context = 'kind-smart-cafe-local'
$ns = 'smart-cafe-local'
$oldKubeconfig = $env:KUBECONFIG
$oldProvider = $env:KIND_EXPERIMENTAL_PROVIDER
$configFile = (Resolve-Path -LiteralPath $Kubeconfig).Path

function K {
    if ($MyInvocation.ExpectingInput) {
        $input | & $Kubectl --context $context --namespace $ns @args
    } else {
        & $Kubectl --context $context --namespace $ns @args
    }
    if ($LASTEXITCODE -ne 0) { throw "kubectl failed: $($args[0]) $($args[1])" }
}
function Local-Tag([string] $source, [string] $name) {
    if ($source.StartsWith('-')) { throw 'Invalid image name' }
    $id = docker image inspect --format '{{.Id}}' $source
    if ($LASTEXITCODE -ne 0 -or $id -notmatch '^sha256:([0-9a-f]{64})$') { throw "Image not found: $source" }
    $tag = 'smartcafe-kind-{0}:{1}' -f $name,$Matches[1].Substring(0,24)
    docker tag $source $tag | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not tag $source" }
    return $tag
}
function Get-MigrationFingerprint([string] $Image) {
    if ($Image -notmatch '^smartcafe-kind-backend:[0-9a-f]{24}$') { throw 'No verified local bootstrap image.' }
    $jar = Join-Path ([IO.Path]::GetTempPath()) ('smart-cafe-' + [Guid]::NewGuid().ToString('N') + '.jar')
    $cid = docker create --entrypoint /bin/false $Image
    if ($LASTEXITCODE -ne 0 -or $cid -notmatch '^[0-9a-f]{64}$') { throw 'Could not inspect the backend image.' }
    try {
        docker cp "$($cid):/app/app.jar" $jar
        if ($LASTEXITCODE -ne 0) { throw 'Could not read the backend migration source.' }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($jar)
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            $names = [string[]]@($zip.Entries | Where-Object {
                $_.FullName -match '^BOOT-INF/classes/(db/(migration|smart-cafe|contracts)/.+|application-verified-db\.properties)$' -and
                -not $_.FullName.EndsWith('/')
            } | ForEach-Object FullName)
            [Array]::Sort($names,[StringComparer]::Ordinal)
            if ($names.Count -lt 2 -or $names -notcontains 'BOOT-INF/classes/application-verified-db.properties') {
                throw 'Backend is missing verified Flyway sources.'
            }
            $lines = foreach ($name in $names) {
                $stream = $zip.GetEntry($name).Open()
                try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') }
                finally { $stream.Dispose() }
                "$hash $name"
            }
            $payload = [Text.Encoding]::UTF8.GetBytes(($lines -join [char]10))
            return ([BitConverter]::ToString($sha.ComputeHash($payload))).Replace('-','').ToLowerInvariant()
        } finally {
            $sha.Dispose()
            $zip.Dispose()
        }
    } finally {
        docker rm $cid | Out-Null
        if (Test-Path -LiteralPath $jar) { Remove-Item -LiteralPath $jar }
    }
}
function New-RandomSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
}
function Wait-FrontendRestored([string] $ExpectedImage) {
    $watch = [Diagnostics.Stopwatch]::StartNew()
    do {
        $deploy = K get deployment frontend -o json | ConvertFrom-Json
        $progress = ($deploy.status.conditions | Where-Object type -eq 'Progressing').reason
        if ($deploy.spec.template.spec.containers[0].image -eq $ExpectedImage -and
            $deploy.status.observedGeneration -ge $deploy.metadata.generation -and
            $deploy.status.updatedReplicas -eq $deploy.spec.replicas -and
            $deploy.status.availableReplicas -eq $deploy.spec.replicas -and
            $progress -ne 'ProgressDeadlineExceeded') {
            Write-Host 'Frontend rollback is ready.'
            return
        }
        Start-Sleep -Seconds 2
    } while ($watch.Elapsed.TotalSeconds -lt 60)
    throw 'Frontend rollback did not become ready within 60 seconds.'
}
function Test-SmartCafe {
    $pf = Start-Process -FilePath $Kubectl -ArgumentList @('--context',$context,'--namespace',$ns,'port-forward','--address','127.0.0.1','service/frontend',"$($Port):8080") -WindowStyle Hidden -PassThru
    $url = "http://127.0.0.1:$Port"
    try {
        $ready = $false
        for ($i=0; $i -lt 25; $i++) {
            if ($pf.HasExited) { throw 'Port-forward exited; use an unused port.' }
            try {
                $null = Invoke-WebRequest -UseBasicParsing "$url/" -TimeoutSec 2
                $ready = $true
                break
            } catch { Start-Sleep -Seconds 1 }
        }
        if (-not $ready -or $pf.HasExited) { throw 'Port-forward not ready.' }
        foreach ($path in @('/','/healthz','/api/v1/home/highlights','/api/v1/customer/menu/items')) {
            $res = Invoke-WebRequest -UseBasicParsing "$url$path" -TimeoutSec 12
            if ($res.StatusCode -ne 200) { throw "$path did not return HTTP 200" }
            $body = if ($res.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($res.Content) } else { [string]$res.Content }
            if ($path -eq '/healthz') {
                if (($body | ConvertFrom-Json).status -ne 'UP') { throw 'Spring health is not UP' }
            } elseif ($path.StartsWith('/api/')) {
                $null = $body | ConvertFrom-Json
            } elseif ($body -notmatch '(?i)<html') {
                throw 'Frontend HTML missing'
            }
            Write-Host "HTTP 200 $path"
        }
    } finally {
        if (-not $pf.HasExited) { Stop-Process -InputObject $pf }
    }
}

try {
    $env:KUBECONFIG = $configFile
    $env:KIND_EXPERIMENTAL_PROVIDER = 'docker'
    $clusters = & $Kind get clusters
    if ($LASTEXITCODE -ne 0 -or $clusters -notcontains $ns) { throw "Create the dedicated kind cluster named $ns first." }
    $server = K config view --minify -o 'jsonpath={.clusters[0].cluster.server}'
    if ($server -notmatch '^https://127\.0\.0\.1:\d+$') { throw 'Refusing non-loopback Kubernetes endpoint.' }
    $node = "$ns-control-plane"
    $details = docker inspect --type container $node
    if ($LASTEXITCODE -ne 0) { throw 'Docker node not found.' }
    $provider = ($details | ConvertFrom-Json)[0].Config.Labels.'io.x-k8s.kind.cluster'
    if ($LASTEXITCODE -ne 0 -or $provider -ne $ns) { throw 'Refusing a non-dedicated Docker node.' }
    $binding = docker port $node 6443/tcp
    if ($LASTEXITCODE -ne 0 -or $binding -notcontains $server.Substring(8)) { throw 'Kubeconfig does not match the dedicated Docker node.' }

    $front = Local-Tag $FrontendImage 'frontend'
    $back = Local-Tag $BackendImage 'backend'
    $fingerprint = Get-MigrationFingerprint $back
    $namespaceExists = K get namespace $ns --ignore-not-found -o name
    $job = $null
    if ($namespaceExists) {
        $jobJson = K get job flyway-bootstrap --ignore-not-found -o json
        if ($jobJson) { $job = $jobJson | ConvertFrom-Json }
        if (-not $job -and (K get pvc data-mysql-0 --ignore-not-found -o name)) {
            throw 'Existing MySQL data without a bootstrap record. Refusing to reprovision.'
        }
        if ($job) {
            $stored = $job.metadata.annotations.'smart-cafe.local/migrations-sha256'
            if (-not $stored) {
                $stored = Get-MigrationFingerprint $job.spec.template.spec.containers[0].image
            }
            if ($stored -ne $fingerprint) {
                throw 'MIGRATIONS_CHANGED: use a fresh, isolated demo cluster; existing MySQL has not been modified.'
            }
        }
    }
    $readyImages = @{}
    if ($namespaceExists) {
        $running = (K get deployment -o json | ConvertFrom-Json).items
        foreach ($d in $running) {
            if ($d.status.observedGeneration -ge $d.metadata.generation -and
                $d.status.updatedReplicas -eq $d.spec.replicas -and
                $d.status.availableReplicas -eq $d.spec.replicas -and
                $d.spec.replicas -gt 0) {
                $readyImages[$d.metadata.name] = $d.spec.template.spec.containers[0].image
            }
        }
    }
    $imagesToLoad = @()
    if ($readyImages['frontend'] -ne $front) { $imagesToLoad += $front }
    if ($readyImages['backend'] -ne $back) { $imagesToLoad += $back }
    if ($imagesToLoad.Count -gt 0) {
        & $Kind load docker-image @imagesToLoad --name $ns
        if ($LASTEXITCODE -ne 0) { throw 'Application image load failed.' }
    } else {
        Write-Host 'Reusing matching images from ready local deployments.'
    }
    if (-not $namespaceExists) { K create namespace $ns }
    if (-not (K get secret smart-cafe-local --ignore-not-found -o name)) {
        if ((K get pvc data-mysql-0 --ignore-not-found -o name) -or (K get job flyway-bootstrap --ignore-not-found -o name)) {
            throw 'Database exists but its Secret is missing. Do not replace its credentials.'
        }
        @{
            apiVersion='v1'; kind='Secret'; metadata=@{name='smart-cafe-local'}; type='Opaque'
            stringData=@{'db-password'=New-RandomSecret; 'db-root-password'=New-RandomSecret; 'auth-secret'=New-RandomSecret}
        } | ConvertTo-Json -Depth 4 | K create -f -
    }
    K apply -f (Join-Path $PSScriptRoot 'mysql.yaml')
    K rollout status statefulset/mysql --timeout=180s
    if (-not $job) {
        (Get-Content (Join-Path $PSScriptRoot 'bootstrap.yaml') -Raw).Replace('smartcafe-kind-backend:local',$back).Replace('MIGRATION_FINGERPRINT',$fingerprint) | K create -f -
    }
    try {
        K wait --for=condition=complete job/flyway-bootstrap --timeout=190s
    } catch {
        K logs job/flyway-bootstrap --tail=30
        throw
    }
    $nginxFile = Join-Path $PSScriptRoot 'nginx.conf'
    $hash = (Get-FileHash $nginxFile).Hash.Substring(0,16).ToLowerInvariant()
    $nginx = "smart-cafe-nginx-$hash"
    if (-not (K get configmap $nginx --ignore-not-found -o name)) {
        K create configmap $nginx "--from-file=default.conf=$nginxFile"
    }
    (Get-Content (Join-Path $PSScriptRoot 'apps.yaml') -Raw).Replace('smartcafe-kind-frontend:local',$front).Replace('smartcafe-kind-backend:local',$back).Replace('name: smart-cafe-nginx }', "name: $nginx }") | K apply -f -
    K rollout status deployment/backend --timeout=165s
    K rollout status deployment/frontend --timeout=60s
    Test-SmartCafe

    if ($VerifyRollback) {
        $pvc = K get pvc data-mysql-0 -o 'jsonpath={.metadata.uid}'
        $mysqlPod = K get pod mysql-0 -o 'jsonpath={.metadata.uid}'
        $old = K get deployment frontend -o 'jsonpath={.spec.template.spec.containers[0].image}'
        $missing = 'smartcafe-kind-frontend:missing-' + [Guid]::NewGuid().ToString('N')
        K set image deployment/frontend "frontend=$missing"
        try {
            & $Kubectl --context $context --namespace $ns rollout status deployment/frontend --timeout=60s
            if ($LASTEXITCODE -eq 0) { throw 'Expected rollout failure did not occur.' }
            $status = (K get deployment frontend -o json | ConvertFrom-Json).status
            $reason = ($status.conditions | Where-Object type -eq 'Progressing').reason
            if ($reason -ne 'ProgressDeadlineExceeded') { throw "Unexpected rollout failure reason: $reason" }
            Test-SmartCafe
        } finally {
            K rollout undo deployment/frontend
            Wait-FrontendRestored $old
        }
        if ((K get deployment frontend -o 'jsonpath={.spec.template.spec.containers[0].image}') -ne $old) { throw 'Prior image was not restored' }
        if ((K get pvc data-mysql-0 -o 'jsonpath={.metadata.uid}') -ne $pvc -or (K get pod mysql-0 -o 'jsonpath={.metadata.uid}') -ne $mysqlPod) { throw 'MySQL changed during rollback' }
        Test-SmartCafe
        Write-Host 'ROLLBACK_OK: prior frontend restored, MySQL pod and PVC unchanged.'
    }
    K get 'deployment,statefulset,pvc,job'
} finally {
    $env:KUBECONFIG = $oldKubeconfig
    $env:KIND_EXPERIMENTAL_PROVIDER = $oldProvider
}
