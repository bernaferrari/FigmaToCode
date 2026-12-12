import { strToU8, type Zippable } from "fflate";
import gradleWrapper from "./gradleWrapper.json";

export function composeProjectFiles(
  code: string,
  entry = code.match(/^fun ([A-Za-z][\w]*Screen)\(\) \{/m)?.[1],
): Zippable {
  if (!entry)
    throw new Error("An Android starter requires a Compose screen export.");
  const namespace = "local.figma.exported";
  const sources = {
    "settings.gradle.kts": `pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = "FigmaExport"
`,
    "gradle.properties": `android.useAndroidX=true
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8
`,
    "build.gradle.kts": `plugins {
    id("com.android.application") version "9.5.3"
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21"
}
android {
    namespace = "${namespace}"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "${namespace}"
        minSdk = 24
        targetSdk = 37
    }
    buildFeatures { compose = true }
}
dependencies {
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.foundation:foundation:1.12.1")
    implementation("androidx.compose.material3:material3:1.4.0")
    implementation("androidx.compose.ui:ui-tooling-preview:1.12.1")
    debugImplementation("androidx.compose.ui:ui-tooling:1.12.1")
}
`,
    "src/main/AndroidManifest.xml": `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="Figma export" android:theme="@android:style/Theme.Material.Light.NoActionBar">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    "src/main/kotlin/GeneratedScreen.kt": `package ${namespace}\n\n${code}\n`,
    "src/main/kotlin/MainActivity.kt": `package ${namespace}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { ${entry}() } }
    }
}
`,
    "README.md": `# Figma Compose export

Open this folder in Android Studio. With JDK 17 and Android SDK 37.2 installed, run \`./gradlew assembleDebug\` on macOS or Linux, or \`gradlew.bat assembleDebug\` on Windows. The wrapper downloads and verifies the pinned Gradle distribution on first use.

The generated composable is in \`src/main/kotlin/GeneratedScreen.kt\`.
`,
  };
  const jar = new Uint8Array(gradleWrapper.jarHex.length / 2);
  for (let index = 0; index < jar.length; index++) {
    jar[index] = parseInt(
      gradleWrapper.jarHex.slice(index * 2, index * 2 + 2),
      16,
    );
  }
  return {
    ...Object.fromEntries(
      Object.entries(sources).map(([path, content]) => [
        path,
        strToU8(content),
      ]),
    ),
    gradlew: [strToU8(gradleWrapper.shell), { os: 3, attrs: 0o100755 << 16 }],
    "gradlew.bat": strToU8(gradleWrapper.batch),
    "gradle/wrapper/gradle-wrapper.jar": jar,
    "gradle/wrapper/gradle-wrapper.properties": strToU8(
      gradleWrapper.properties,
    ),
  };
}
