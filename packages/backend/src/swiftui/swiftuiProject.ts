import type { Zippable } from "fflate";
import { encodeText, writeJson } from "../common/projectFiles";

export const swiftUIAppSource = `import SwiftUI

@main
struct FigmaExportApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}
`;

// Keep the starter's identifiers stable so source and assets can be replaced
// without Xcode treating them as new files.
export const swiftUIProject = `// !$*UTF8*$!
{
    archiveVersion = 1;
    objectVersion = 56;
    objects = {
        A00000000000000000000001 /* FigmaExport */ = {
            isa = PBXProject;
            buildConfigurationList = A00000000000000000000002;
            compatibilityVersion = "Xcode 14.0";
            developmentRegion = en;
            knownRegions = (en, Base);
            mainGroup = A00000000000000000000003;
            productRefGroup = A00000000000000000000004;
            targets = (A00000000000000000000005);
        };
        A00000000000000000000002 = {
            isa = XCConfigurationList;
            buildConfigurations = (A00000000000000000000006, A00000000000000000000007);
            defaultConfigurationIsVisible = 0;
            defaultConfigurationName = Release;
        };
        A00000000000000000000003 = {
            isa = PBXGroup;
            children = (A00000000000000000000008, A00000000000000000000009, A0000000000000000000000A, A00000000000000000000014, A00000000000000000000004);
            sourceTree = "<group>";
        };
        A00000000000000000000004 = {
            isa = PBXGroup;
            children = (A0000000000000000000000B);
            name = Products;
            sourceTree = "<group>";
        };
        A00000000000000000000005 /* FigmaExport */ = {
            isa = PBXNativeTarget;
            buildConfigurationList = A0000000000000000000000C;
            buildPhases = (A0000000000000000000000D, A0000000000000000000000E);
            name = FigmaExport;
            productName = FigmaExport;
            productReference = A0000000000000000000000B;
            productType = "com.apple.product-type.application";
        };
        A00000000000000000000006 = {
            isa = XCBuildConfiguration;
            buildSettings = {
                IPHONEOS_DEPLOYMENT_TARGET = 16.0;
                SDKROOT = iphoneos;
                SWIFT_OPTIMIZATION_LEVEL = "-Onone";
            };
            name = Debug;
        };
        A00000000000000000000007 = {
            isa = XCBuildConfiguration;
            buildSettings = {
                IPHONEOS_DEPLOYMENT_TARGET = 16.0;
                SDKROOT = iphoneos;
                SWIFT_COMPILATION_MODE = wholemodule;
            };
            name = Release;
        };
        A00000000000000000000008 /* ContentView.swift */ = {
            isa = PBXFileReference;
            lastKnownFileType = sourcecode.swift;
            path = ContentView.swift;
            sourceTree = "<group>";
        };
        A00000000000000000000009 /* FigmaExportApp.swift */ = {
            isa = PBXFileReference;
            lastKnownFileType = sourcecode.swift;
            path = FigmaExportApp.swift;
            sourceTree = "<group>";
        };
        A0000000000000000000000A /* Assets.xcassets */ = {
            isa = PBXFileReference;
            lastKnownFileType = folder.assetcatalog;
            path = Assets.xcassets;
            sourceTree = "<group>";
        };
        A0000000000000000000000B /* FigmaExport.app */ = {
            isa = PBXFileReference;
            explicitFileType = wrapper.application;
            includeInIndex = 0;
            path = FigmaExport.app;
            sourceTree = BUILT_PRODUCTS_DIR;
        };
        A0000000000000000000000C = {
            isa = XCConfigurationList;
            buildConfigurations = (A00000000000000000000012, A00000000000000000000013);
            defaultConfigurationIsVisible = 0;
            defaultConfigurationName = Release;
        };
        A0000000000000000000000D = {
            isa = PBXSourcesBuildPhase;
            buildActionMask = 2147483647;
            files = (A0000000000000000000000F, A00000000000000000000010);
            runOnlyForDeploymentPostprocessing = 0;
        };
        A0000000000000000000000E = {
            isa = PBXResourcesBuildPhase;
            buildActionMask = 2147483647;
            files = (A00000000000000000000011);
            runOnlyForDeploymentPostprocessing = 0;
        };
        A0000000000000000000000F = { isa = PBXBuildFile; fileRef = A00000000000000000000008; };
        A00000000000000000000010 = { isa = PBXBuildFile; fileRef = A00000000000000000000009; };
        A00000000000000000000011 = { isa = PBXBuildFile; fileRef = A0000000000000000000000A; };
        A00000000000000000000012 = {
            isa = XCBuildConfiguration;
            baseConfigurationReference = A00000000000000000000014;
            buildSettings = {};
            name = Debug;
        };
        A00000000000000000000013 = {
            isa = XCBuildConfiguration;
            baseConfigurationReference = A00000000000000000000014;
            buildSettings = {};
            name = Release;
        };
        A00000000000000000000014 = {
            isa = PBXFileReference;
            lastKnownFileType = text.xcconfig;
            path = FigmaExport.xcconfig;
            sourceTree = SOURCE_ROOT;
        };
    };
    rootObject = A00000000000000000000001;
}
`;

export const swiftUIProjectSettings = `GENERATE_INFOPLIST_FILE = YES
INFOPLIST_KEY_UIApplicationSceneManifest_Generation = YES
INFOPLIST_KEY_UILaunchScreen_Generation = YES
PRODUCT_BUNDLE_IDENTIFIER = local.figma.exported
PRODUCT_NAME = FigmaExport
SUPPORTED_PLATFORMS = iphoneos iphonesimulator
SWIFT_VERSION = 5.0
TARGETED_DEVICE_FAMILY = 1,2
`;

export function swiftUIProjectFiles(code: string, rootDir: string): Zippable {
  const files: Zippable = {};
  files[`${rootDir}/FigmaExport.xcodeproj/project.pbxproj`] =
    encodeText(swiftUIProject);
  files[`${rootDir}/FigmaExport.xcconfig`] = encodeText(swiftUIProjectSettings);
  files[`${rootDir}/FigmaExportApp.swift`] = encodeText(swiftUIAppSource);
  files[`${rootDir}/Assets.xcassets/Contents.json`] = writeJson({
    info: {
      author: "xcode",
      version: 1,
    },
  });
  files[`${rootDir}/README.md`] = encodeText(`# ${rootDir}

SwiftUI source generated by Figma to Code.

## Run the starter

Open \`FigmaExport.xcodeproj\` in Xcode, select an iOS simulator, and run the \`FigmaExport\` scheme. The starter targets iOS 16 and later. To use a physical device, configure your signing team and bundle identifier in Xcode.

## Integrate into an existing app

Copy \`ContentView.swift\` and the image sets from \`Assets.xcassets\` into your SwiftUI target. Review previews, accessibility labels, dynamic type, navigation, app state, and device-size behavior.
`);
  files[`${rootDir}/ContentView.swift`] = encodeText(code);
  return files;
}
