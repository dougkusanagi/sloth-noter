import java.util.Properties
import java.security.KeyStore
import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 36
    namespace = "dev.slothnote.app"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        applicationId = "dev.slothnote.app"
        minSdk = 26
        targetSdk = 36
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    signingConfigs {
        val folder = File(System.getProperty("user.home"), ".sloth-note/android")
        val configured = System.getenv("ANDROID_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
        val passwordFile = folder.resolve("password.txt")
        create("release") {
            storeFile = configured?.let { file(it) } ?: folder.resolve("sloth-note.p12")
            storePassword = if (configured != null) System.getenv("ANDROID_KEYSTORE_PASSWORD")
                else passwordFile.takeIf { it.isFile }?.readText()?.trim()
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")?.takeIf { it.isNotBlank() } ?: "sloth-note"
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")?.takeIf { it.isNotBlank() } ?: storePassword
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                *fileTree(".") { include("**/*.pro") }
                    .plus(getDefaultProguardFile("proguard-android-optimize.txt"))
                    .toList().toTypedArray()
            )
        }
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
    buildFeatures {
        buildConfig = true
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.2")
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    implementation("com.google.mlkit:genai-summarization:1.0.0-beta1")
    implementation("com.google.mlkit:genai-proofreading:1.0.0-beta1")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = "tauri.build.gradle.kts")
// Keep updates installable across workstations and CI. Only the public fingerprint belongs here.
val releaseKey = android.signingConfigs.getByName("release")
val checkReleaseCertificate = tasks.register("checkReleaseCertificate") {
    doLast {
        val path = requireNotNull(releaseKey.storeFile)
        val password = releaseKey.storePassword
        check(path.isFile && !password.isNullOrBlank()) {
            "Configure a assinatura do Sloth Note conforme docs/android-assinatura.md."
        }
        val store = KeyStore.getInstance(path, password.toCharArray())
        val cert = requireNotNull(store.getCertificate(releaseKey.keyAlias)) { "Alias de assinatura inválido" }
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(cert.encoded)
            .joinToString("") { "%02x".format(it) }
        check(fingerprint == "ae02cc2e7be59a2f192ef8a379ed43d072b172a318f2af3f5fec26250b313974") {
            "Assinatura Android incompatível. Consulte docs/android-assinatura.md."
        }
    }
}
tasks.matching { it.name.startsWith("validateSigning") && it.name.endsWith("Release") }
    .configureEach { dependsOn(checkReleaseCertificate) }
