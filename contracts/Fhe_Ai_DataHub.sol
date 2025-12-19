pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract Fhe_Ai_DataHub is ZamaEthereumConfig {
    
    // Struct to store encrypted data and metadata
    struct EncryptedData {
        euint32 encryptedValue;      // Encrypted data value
        address owner;               // Owner of the data
        uint256 timestamp;           // Timestamp of data creation
        uint32 decryptedValue;       // Decrypted value after verification
        bool isVerified;             // Verification status
    }
    
    // Mapping to store encrypted data by ID
    mapping(string => EncryptedData) public encryptedData;
    
    // Array to store all data IDs
    string[] public dataIds;
    
    // Events for data creation and decryption verification
    event DataCreated(string indexed dataId, address indexed owner);
    event DecryptionVerified(string indexed dataId, uint32 decryptedValue);
    
    // Constructor to initialize the contract
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create new encrypted data entry
    function createEncryptedData(
        string calldata dataId,
        externalEuint32 encryptedValue,
        bytes calldata inputProof
    ) external {
        // Check if data ID already exists
        require(bytes(encryptedData[dataId].owner).length == 0, "Data ID already exists");
        
        // Validate the encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        // Store the encrypted data
        encryptedData[dataId] = EncryptedData({
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            owner: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        // Allow this contract to use the encrypted value
        FHE.allowThis(encryptedData[dataId].encryptedValue);
        
        // Make the encrypted value publicly decryptable
        FHE.makePubliclyDecryptable(encryptedData[dataId].encryptedValue);
        
        // Add the data ID to the array
        dataIds.push(dataId);
        
        // Emit the DataCreated event
        emit DataCreated(dataId, msg.sender);
    }
    
    // Function to verify the decryption of encrypted data
    function verifyDecryption(
        string calldata dataId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Check if data ID exists
        require(bytes(encryptedData[dataId].owner).length > 0, "Data ID does not exist");
        // Check if data is already verified
        require(!encryptedData[dataId].isVerified, "Data already verified");
        
        // Prepare ciphertexts array
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(encryptedData[dataId].encryptedValue);
        
        // Verify the decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode the clear value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        // Update the decrypted value and verification status
        encryptedData[dataId].decryptedValue = decodedValue;
        encryptedData[dataId].isVerified = true;
        
        // Emit the DecryptionVerified event
        emit DecryptionVerified(dataId, decodedValue);
    }
    
    // Function to get the encrypted value of a data entry
    function getEncryptedValue(string calldata dataId) external view returns (euint32) {
        // Check if data ID exists
        require(bytes(encryptedData[dataId].owner).length > 0, "Data ID does not exist");
        return encryptedData[dataId].encryptedValue;
    }
    
    // Function to get the details of a data entry
    function getDataDetails(string calldata dataId) external view returns (
        address owner,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        // Check if data ID exists
        require(bytes(encryptedData[dataId].owner).length > 0, "Data ID does not exist");
        EncryptedData storage data = encryptedData[dataId];
        
        return (
            data.owner,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    // Function to get all data IDs
    function getAllDataIds() external view returns (string[] memory) {
        return dataIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}