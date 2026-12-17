import Foundation

struct WeatherSnapshot {
    var condition: String
    var tempC: Double
    var cloudCover: Double
    var updatedAt: String
}

enum WeatherClient {
    static func fetch(lat: Double, lon: Double, completion: @escaping (WeatherSnapshot?) -> Void) {
        var comps = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
        comps.queryItems = [
            URLQueryItem(name: "latitude", value: String(lat)),
            URLQueryItem(name: "longitude", value: String(lon)),
            URLQueryItem(name: "current", value: "temperature_2m,weather_code,cloud_cover"),
            URLQueryItem(name: "timezone", value: "auto")
        ]
        guard let url = comps.url else {
            DispatchQueue.main.async { completion(nil) }
            return
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 8
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let parsed = data.flatMap { parse($0) }
            DispatchQueue.main.async { completion(parsed) }
        }.resume()
    }

    static func loadCache() -> WeatherSnapshot? {
        guard let data = try? Data(contentsOf: MycotoPaths.weatherCache) else { return nil }
        return parseCache(data)
    }

    static func saveCache(_ snap: WeatherSnapshot) {
        let obj: [String: Any] = [
            "condition": snap.condition,
            "tempC": snap.tempC,
            "cloudCover": snap.cloudCover,
            "updatedAt": snap.updatedAt
        ]
        if let data = try? JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted]) {
            try? data.write(to: MycotoPaths.weatherCache, options: .atomic)
        }
    }

    private static func parse(_ data: Data) -> WeatherSnapshot? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let current = root["current"] as? [String: Any] else { return nil }
        let temp = (current["temperature_2m"] as? NSNumber)?.doubleValue ?? 0
        let code = (current["weather_code"] as? NSNumber)?.intValue ?? 0
        let cloud = ((current["cloud_cover"] as? NSNumber)?.doubleValue ?? 0) / 100
        return WeatherSnapshot(
            condition: condition(code: code),
            tempC: (temp * 10).rounded() / 10,
            cloudCover: (cloud * 100).rounded() / 100,
            updatedAt: ContextStamp.iso(Date())
        )
    }

    private static func parseCache(_ data: Data) -> WeatherSnapshot? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let condition = root["condition"] as? String,
              let updatedAt = root["updatedAt"] as? String else { return nil }
        return WeatherSnapshot(
            condition: condition,
            tempC: (root["tempC"] as? NSNumber)?.doubleValue ?? 0,
            cloudCover: (root["cloudCover"] as? NSNumber)?.doubleValue ?? 0,
            updatedAt: updatedAt
        )
    }

    private static func condition(code: Int) -> String {
        switch code {
        case 0, 1: return "clear"
        case 2, 3: return "cloudy"
        case 45, 48: return "fog"
        case 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99: return "rain"
        case 71, 73, 75, 77, 85, 86: return "snow"
        default: return "cloudy"
        }
    }
}

enum ContextStamp {
    static func iso(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ssXXXXX"
        return f.string(from: date)
    }
}
