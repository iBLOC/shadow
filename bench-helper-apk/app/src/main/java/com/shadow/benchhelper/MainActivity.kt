package com.shadow.benchhelper

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.io.File

private const val TAG = "SHADOWBENCH"

// numeric MNNForwardType values from include/MNN/MNNForwardType.h
private val BACKENDS = listOf(
    "CPU" to "0",
    "OPENCL" to "3",
    "VULKAN" to "7",
    "QNN" to "16",
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    BenchScreen()
                }
            }
        }
    }
}

@Composable
fun BenchScreen() {
    val ctx = LocalContext.current
    var log by remember { mutableStateOf("ready - press RUN\n") }
    var running by remember { mutableStateOf(false) }
    val scroll = rememberScrollState()

    fun append(line: String) {
        Log.i(TAG, line)
        log = log + line + "\n"
    }

    fun runAll() {
        if (running) return
        running = true
        Thread {
            try {
                val nativeDir = ctx.applicationInfo.nativeLibraryDir
                append("nativeLibraryDir=$nativeDir")

                // --- APP-DOMAIN DSP NODE PROBE (the decisive QNN question) ---
                append("=== APP DOMAIN /dev DSP NODES ===")
                try {
                    val devDir = File("/dev")
                    val nodes = devDir.list()?.filter {
                        it.contains("adsprpc") || it.contains("fastrpc") ||
                        it.contains("remoteproc") || it.contains("dsp")
                    }?.sorted() ?: emptyList()
                    append("nodes(${nodes.size}): ${nodes.joinToString(", ")}")
                    // GPU nodes too - OpenCL needs /dev/kgsl-3d0
                    val gpuNodes = devDir.list()?.filter {
                        it.contains("kgsl") || it.contains("mali") || it.contains("ion")
                    }?.sorted() ?: emptyList()
                    append("gpuNodes(${gpuNodes.size}): ${gpuNodes.joinToString(", ")}")
                } catch (t: Throwable) {
                    append("dev listing THREW ${t.javaClass.simpleName}: ${t.message}")
                }
                for (node in listOf("/dev/adsprpc-smd", "/dev/fastrpc-adsp", "/dev/kgsl-3d0", "/dev/kgsl-3d1")) {
                    try {
                        File(node).inputStream().close()
                        append("OPEN $node => OK")
                    } catch (t: Throwable) {
                        append("OPEN $node => ${t.javaClass.simpleName}: ${t.message}")
                    }
                }
                // --- skel presence + readability in nativeLibraryDir ---
                append("=== QNN SKEL FILES IN nativeLibraryDir ===")
                try {
                    val skels = File(nativeDir).list()?.filter { it.contains("Qnn", true) }?.sorted() ?: emptyList()
                    append("skels(${skels.size}): ${skels.joinToString(", ")}")
                    for (s in skels) {
                        val f = File(nativeDir, s)
                        append("  $s len=${f.length()} readable=${f.canRead()}")
                    }
                } catch (t: Throwable) {
                    append("skel listing THREW ${t.javaClass.simpleName}: ${t.message}")
                }
                append("uid=${android.os.Process.myUid()}")

                // --- ALSO stage skels into external files dir: the classic QNN-on-Android
                //     location, because the DSP (cdsp) side can often read the app's
                //     external files dir even when it cannot read nativeLibraryDir.
                val extDir = ctx.getExternalFilesDir(null)
                append("externalFilesDir=${extDir?.absolutePath}")
                if (extDir != null) {
                    extDir.mkdirs()
                    var copied = 0
                    try {
                        File(nativeDir).list()?.filter { it.contains("Qnn", true) }?.forEach { s ->
                            val src = File(nativeDir, s)
                            val dst = File(extDir, s)
                            if (!dst.exists() || dst.length() != src.length()) {
                                src.inputStream().use { i -> dst.outputStream().use { o -> i.copyTo(o) } }
                            }
                            dst.setReadable(true, false)
                            copied++
                        }
                    } catch (t: Throwable) {
                        append("skel copy to ext THREW ${t.javaClass.simpleName}: ${t.message}")
                    }
                    append("skels copied to ext: $copied")
                }

                // copy CNN bench models from assets to filesDir (first run)
                val modelsDir = File(ctx.filesDir, "benchmodels")
                modelsDir.mkdirs()
                ctx.assets.list("mnn-benchmodels")?.forEach { name ->
                    val out = File(modelsDir, name)
                    if (!out.exists() || out.length() == 0L) {
                        ctx.assets.open("mnn-benchmodels/$name").use { input ->
                            out.outputStream().use { output -> input.copyTo(output) }
                        }
                    }
                    out.setReadable(true, false)
                }
                append("models: ${modelsDir.list()?.size ?: 0} files")

                val workDir = File(ctx.filesDir, "work").apply { mkdirs() }
                val bench = File(nativeDir, "libmnnbench.so")

                for ((label, num) in BACKENDS) {
                    append("=== backend $label ($num) ===")
                    try {
                        val pb = ProcessBuilder(
                            bench.absolutePath,
                            modelsDir.absolutePath,  // models folder
                            "2",                     // loop
                            "1",                     // warmup
                            num,                     // forward type
                            "4",                     // threads
                            "2",                     // precision
                        ).directory(workDir).redirectErrorStream(true)
                        val env = pb.environment()
                        env["LD_LIBRARY_PATH"] = nativeDir
                        // QNN on Android: the DSP loader searches ADSP_LIBRARY_PATH for the
                        // arch-specific skel. Give it BOTH the native lib dir and the app
                        // external files dir (the latter is the classic DSP-readable spot).
                        val extPath = ctx.getExternalFilesDir(null)?.absolutePath
                        env["ADSP_LIBRARY_PATH"] = if (extPath != null) "$nativeDir:$extPath" else nativeDir
                        env["QNN_DSP_LIBRARY_PATH"] = env["ADSP_LIBRARY_PATH"] ?: nativeDir
                        val p = pb.start()
                        p.inputStream.bufferedReader().forEachLine { line ->
                            Log.i(TAG, "$label: $line")
                            log = log + line + "\n"
                        }
                        val code = p.waitFor()
                        append("=== backend $label exit=$code ===")
                    } catch (t: Throwable) {
                        append("=== backend $label THREW ${t.javaClass.simpleName}: ${t.message} ===")
                    }
                }
                append("ALL DONE")
            } catch (t: Throwable) {
                append("FATAL ${t.javaClass.simpleName}: ${t.message}")
            } finally {
                running = false
            }
        }.start()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.Top,
        horizontalAlignment = Alignment.Start,
    ) {
        // Auto-run on launch: the bench must not depend on the app staying in
        // the foreground (the phone may be in use while it runs).
        LaunchedEffect(Unit) { runAll() }
        Button(
            onClick = { if (!running) runAll() },
            enabled = !running,
        ) {
            Text(if (running) "RUNNING..." else "RUN BENCH")
        }
        Text(
            text = log,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier
                .padding(top = 12.dp)
                .verticalScroll(scroll),
        )
    }
}
