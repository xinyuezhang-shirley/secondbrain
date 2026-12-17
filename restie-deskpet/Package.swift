// swift-tools-version: 5.8
import PackageDescription

let package = Package(
    name: "LumiPet",
    platforms: [.macOS(.v12)],
    products: [.executable(name: "LumiPet", targets: ["LumiPet"])],
    targets: [
        .executableTarget(
            name: "LumiPet",
            linkerSettings: [.linkedFramework("Security")],
            resources: [.process("Resources")]
        )
    ]
)
