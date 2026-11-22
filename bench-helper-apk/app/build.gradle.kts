plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.shadow.benchhelper"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.shadow.benchhelper"
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        // arm64 only: the armeabi-v7a slice of the ONNX Runtime AAR adds
        // ~13 MB and some target devices only have ~300 MB free.
        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        jniLibs {
            // exec'able bench binaries must land extracted in nativeLibraryDir
            useLegacyPackaging = true
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    // ONNX Runtime Mobile: the ORT Vulkan EP is the GPU path that needs no
    // vendored Qualcomm libraries (libvulkan.so is a system library).
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.22.0")
}
